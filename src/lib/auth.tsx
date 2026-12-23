import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  deleteUser,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { Role, UserProfile } from './types';
import { toast } from '../components/ui';

interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  ready: boolean;
  signUp(name: string, email: string, password: string, remember?: boolean): Promise<void>;
  /** `remember` false: this browser session only, and staff are signed out after STAFF_IDLE_MINUTES without use. */
  signIn(email: string, password: string, remember?: boolean): Promise<void>;
  signInWithGoogle(remember?: boolean): Promise<void>;
  /** True when the account signs in with a password (not only with Google). */
  hasPassword: boolean;
  signOut(): Promise<void>;
  rename(name: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  deleteAccount(current?: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

/** Staff on a shared phone (the door phone) who did not tick "Remember me" are signed out after this long idle. */
export const STAFF_IDLE_MINUTES = 30;
const REMEMBER_KEY = 'msb-remember';
export function rememberChoice(): boolean {
  try { return localStorage.getItem(REMEMBER_KEY) !== '0'; } catch { return true; }
}
async function applyRemember(remember: boolean) {
  try { localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0'); } catch { /* storage blocked */ }
  if (!remember) forgetAccount();
  if (auth) await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
}

/**
 * "Remember me" also remembers who signed in on this device (the email address and whether with Google), so the
 * sign-in form is filled in next time. Kept only in this browser's storage, never sent anywhere; unticking the box,
 * tapping "Not you?" or deleting the account removes it.
 */
const ACCOUNT_KEY = 'msb-remember-account';
export interface RememberedAccount { email: string; method: 'password' | 'google' }
export function rememberedAccount(): RememberedAccount | null {
  try {
    const v = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
    return v && typeof v.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(v.email) ? { email: v.email, method: v.method === 'google' ? 'google' : 'password' } : null;
  } catch { return null; }
}
function saveAccount(email: string | null | undefined, method: RememberedAccount['method']) {
  if (!email) return;
  try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ email, method })); } catch { /* storage blocked */ }
}
export function forgetAccount() {
  try { localStorage.removeItem(ACCOUNT_KEY); } catch { /* storage blocked */ }
}

/**
 * Whether this device was signed in last time ('staff' for staff accounts), read before Firebase answers so the
 * menu bar can show the right buttons on a refresh instead of flashing "Sign in". A display hint only: it unlocks
 * nothing (pages and the database still check the real sign-in). Kept for the browser session only when
 * "Remember me" was off, like the sign-in itself.
 */
const HINT_KEY = 'msb-signed-in';
export function authHint(): 'user' | 'staff' | null {
  try {
    const v = localStorage.getItem(HINT_KEY) ?? sessionStorage.getItem(HINT_KEY);
    return v === 'user' || v === 'staff' ? v : null;
  } catch { return null; }
}
function saveAuthHint(v: 'user' | 'staff' | null) {
  try {
    localStorage.removeItem(HINT_KEY);
    sessionStorage.removeItem(HINT_KEY);
    if (v) (rememberChoice() ? localStorage : sessionStorage).setItem(HINT_KEY, v);
  } catch { /* storage blocked: the menu waits for Firebase instead */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  // Not known until Firebase answers. The pre-built pages are made with "not known" too, so they never show
  // "Sign in" (or anything else for signed-out visitors) to someone who is signed in.
  const [ready, setReady] = useState(() => typeof window !== 'undefined' && !auth);

  useEffect(() => {
    if (!auth) return;
    let unProfile: (() => void) | undefined;
    const un = onAuthStateChanged(auth, (u) => {
      setUser(u);
      unProfile?.();
      setProfile(null);
      if (!u) saveAuthHint(null);
      else if (!authHint()) saveAuthHint('user');
      if (u && db) {
        unProfile = onSnapshot(
          doc(db, 'users', u.uid),
          (d) => {
            const x = d.data();
            setProfile(x ? { uid: u.uid, name: x.name, email: x.email, role: x.role, active: x.active } : null);
            if (x) saveAuthHint(can.dashboard(x.role) ? 'staff' : 'user');
            // First Google sign-in: create the customer profile (email sign-up creates it itself).
            if (!x && !d.metadata.fromCache && u.email && u.providerData.some((p) => p.providerId === 'google.com')) {
              void setDoc(doc(db!, 'users', u.uid), {
                name: (u.displayName || u.email.split('@')[0]).slice(0, 80),
                email: u.email,
                role: 'USER',
                active: true,
                createdAt: serverTimestamp(),
              }).catch(() => undefined);
            }
            setReady(true);
          },
          () => setReady(true),
        );
      } else setReady(true);
    });
    return () => {
      un();
      unProfile?.();
    };
  }, []);

  // Shared devices: staff who chose not to stay signed in are signed out after a while without use.
  const staffSession = !!profile && profile.role !== 'USER';
  useEffect(() => {
    if (!auth || !staffSession || rememberChoice()) return;
    const limit = STAFF_IDLE_MINUTES * 60_000;
    let last = Date.now();
    const seen = () => { last = Date.now(); };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, seen, { passive: true }));
    const t = setInterval(() => {
      if (Date.now() - last < limit) return;
      clearInterval(t);
      void fbSignOut(auth!).then(() => toast(`You were signed out after ${STAFF_IDLE_MINUTES} minutes without use.`));
    }, 30_000);
    return () => {
      clearInterval(t);
      events.forEach((e) => window.removeEventListener(e, seen));
    };
  }, [staffSession]);

  const value: AuthState = {
    user,
    profile,
    ready,
    async signUp(name, email, password, remember = true) {
      if (!auth || !db) throw new Error('Accounts are not set up yet.');
      await applyRemember(remember);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (remember) saveAccount(cred.user.email, 'password');
      await updateProfile(cred.user, { displayName: name.trim() });
      await setDoc(doc(db, 'users', cred.user.uid), {
        name: name.trim(),
        email: cred.user.email,
        role: 'USER',
        active: true,
        createdAt: serverTimestamp(),
      });
    },
    async signIn(email, password, remember = true) {
      if (!auth) throw new Error('Accounts are not set up yet.');
      await applyRemember(remember);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (remember) saveAccount(cred.user.email, 'password');
    },
    async signInWithGoogle(remember = true) {
      if (!auth) throw new Error('Accounts are not set up yet.');
      await applyRemember(remember);
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      if (remember) saveAccount(cred.user.email, 'google');
    },
    hasPassword: Boolean(user?.providerData.some((p) => p.providerId === 'password')),
    async signOut() {
      if (auth) await fbSignOut(auth);
    },
    async rename(name) {
      if (!auth?.currentUser || !db) return;
      await updateProfile(auth.currentUser, { displayName: name.trim() });
      await updateDoc(doc(db, 'users', auth.currentUser.uid), { name: name.trim() });
    },
    async changePassword(current, next) {
      const u = auth?.currentUser;
      if (!u?.email) return;
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
      await updatePassword(u, next);
    },
    async deleteAccount(current) {
      const u = auth?.currentUser;
      if (!u?.email || !db) return;
      if (current) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
      else await reauthenticateWithPopup(u, new GoogleAuthProvider());
      await deleteDoc(doc(db, 'users', u.uid));
      await deleteUser(u);
      forgetAccount();
    },
    async resetPassword(email) {
      if (auth) await sendPasswordResetEmail(auth, email.trim());
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside provider');
  return v;
}

export const STAFF_ROLES: Role[] = ['SUPER_ADMIN', 'ADMIN', 'EVENT_MANAGER', 'FINANCE', 'TICKET_SCANNER'];
export const can = {
  dashboard: (r?: Role) => !!r && STAFF_ROLES.includes(r),
  events: (r?: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'EVENT_MANAGER',
  reports: (r?: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'EVENT_MANAGER' || r === 'FINANCE',
  gallery: (r?: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'EVENT_MANAGER',
  vendors: (r?: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'EVENT_MANAGER',
  content: (r?: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN',
  users: (r?: Role) => r === 'SUPER_ADMIN',
  activity: (r?: Role) => r === 'SUPER_ADMIN',
  scan: (r?: Role) => r === 'SUPER_ADMIN' || r === 'ADMIN' || r === 'EVENT_MANAGER' || r === 'TICKET_SCANNER',
};

export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found'))
    return 'Email or password is incorrect.';
  if (code.includes('email-already-in-use')) return 'An account with this email already exists. Sign in instead.';
  if (code.includes('weak-password')) return 'Choose a password of at least 8 characters.';
  if (code.includes('too-many-requests')) return 'Too many attempts. Wait a few minutes, then try again.';
  if (code.includes('network')) return 'No connection. Check your signal and try again.';
  if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) return 'Google sign-in was closed before it finished.';
  if (code.includes('popup-blocked')) return 'The browser blocked the Google window. Allow pop-ups for this site and try again.';
  if (code.includes('account-exists-with-different-credential')) return 'This email already has an account. Sign in with your email and password.';
  if (code.includes('unauthorized-domain')) return 'Google sign-in is not allowed on this web address yet.';
  if (code.includes('requires-recent-login')) return 'Please sign in again, then try once more.';
  return 'Something went wrong. Please try again.';
}

/** The question both Sign out buttons ask first. */
export const SIGN_OUT_QUESTION = {
  title: 'Sign out?',
  message: 'You will need to sign in again to see your tickets and buy more.',
  confirmLabel: 'Sign out',
  cancelLabel: 'Cancel',
} as const;
