/**
 * The site error log: problems visitors and staff run into (a page that crashed, a checkout, sign-in, scan, transfer
 * or upload that failed for an unexpected reason), so a super admin hears about them before a customer has to call.
 *
 * Small and private on purpose: the kind, the error code, a short cleaned message, the page, the browser family and
 * the release, and the account id if someone is signed in. No emails, names or form contents. Entries can never be
 * edited or deleted, and only super admins can read them (firestore.rules).
 */
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

export const ERROR_KINDS = {
  page: 'Pages',
  signin: 'Sign-in',
  checkout: 'Checkout',
  scan: 'Door scanner',
  transfer: 'Ticket transfers',
  upload: 'Photo uploads',
  form: 'Forms',
} as const;
export type ErrorKind = keyof typeof ERROR_KINDS;

/** At most this many reports from one tab, so a broken page cannot flood the log. */
const PER_TAB_LIMIT = 15;
const sent = new Set<string>();
const RELEASE = (typeof __RELEASE__ === 'string' ? __RELEASE__ : 'dev').slice(0, 40);

/** "Chrome on Android", "Safari on iPhone": enough to reproduce, nothing that identifies a person. */
export function browserFamily(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR\//.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other browser';
  const os = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'other system';
  return `${browser} on ${os}`;
}

/** Short and free of anything personal: email addresses, phone numbers and long ids are blanked out. */
export function cleanMessage(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\+?\d[\d ()-]{7,}\d/g, '[number]')
    .replace(/\b[A-Za-z0-9_-]{20,}\b/g, '[id]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/** Mistakes that are the person's own (a typo, a closed pop-up, no signal): not worth reporting. */
const OWN_MISTAKES = /auth\/(invalid-credential|wrong-password|user-not-found|invalid-email|email-already-in-use|weak-password|password-does-not-meet-requirements|popup-closed-by-user|cancelled-popup-request|too-many-requests|network-request-failed|missing-password|user-disabled)/;

export function reportError(kind: ErrorKind, err: unknown, detail = ''): void {
  try {
    if (!db || typeof window === 'undefined') return;
    const e = err as { code?: unknown; message?: unknown; name?: unknown } | null;
    const code = String(e?.code ?? e?.name ?? 'error').slice(0, 80);
    if (OWN_MISTAKES.test(code)) return;
    if (!navigator.onLine) return; // offline is not a site error
    const message = cleanMessage(`${String(e?.message ?? err ?? '')} ${detail}`.trim());
    const page = window.location.pathname.replace(/\/claim\/[^/]+/, '/claim/[code]').slice(0, 200);
    const key = `${kind}|${code}|${message.slice(0, 80)}|${page}`;
    if (sent.has(key) || sent.size >= PER_TAB_LIMIT) return;
    sent.add(key);
    void addDoc(collection(db, 'error_log'), {
      at: serverTimestamp(),
      kind,
      code,
      message,
      page,
      browser: browserFamily(),
      release: RELEASE,
      uid: auth?.currentUser?.uid ?? '',
    }).catch(() => undefined);
  } catch { /* never let reporting break the page */ }
}

/** Catches errors nobody handled, so they reach the log too. */
export function watchUnhandledErrors() {
  window.addEventListener('error', (e) => {
    if (e.error) reportError('page', e.error);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { code?: string } | undefined;
    // Firestore and auth errors are handled where they happen; only report the unexpected.
    if (r && typeof r === 'object' && 'code' in r) return;
    reportError('page', e.reason);
  });
}
