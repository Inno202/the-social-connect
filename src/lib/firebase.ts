import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';

const env = import.meta.env;
export const useEmulators = env.VITE_USE_EMULATORS === 'true';
const hasConfig = Boolean(env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_API_KEY && !String(env.VITE_FIREBASE_API_KEY).startsWith('your-'));

/** True when the site can talk to Firebase (a real project or the local emulators). */
export const firebaseReady = typeof window !== 'undefined' && (useEmulators || hasConfig);

/**
 * Where Google sign-in runs. Normally the project's firebaseapp.com address, which Google's account screen then names.
 * Once the publish copied the sign-in helper onto this site (VITE_AUTH_HELPER, see scripts/auth-helper.mjs) and the
 * owner switched it on (VITE_AUTH_ON_SITE, after adding this site to the Google sign-in client), it runs on the
 * site's own address instead, so the account screen names msb.clientdev.co.za.
 */
function authDomain(): string {
  const fallback = env.VITE_FIREBASE_AUTH_DOMAIN;
  if (env.VITE_AUTH_ON_SITE !== 'true' || env.VITE_AUTH_HELPER !== 'ok' || env.BASE_URL !== '/') return fallback;
  try {
    const site = new URL(env.VITE_SITE_ORIGIN).host;
    return window.location.host === site ? site : fallback;
  } catch {
    return fallback;
  }
}

/** True when Google sign-in runs on this site's own address (so its helper files can be fetched ahead of time). */
export const authOnSite = firebaseReady && !useEmulators && authDomain() !== env.VITE_FIREBASE_AUTH_DOMAIN;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (firebaseReady) {
  app = initializeApp(
    useEmulators
      ? { apiKey: 'demo-key', projectId: 'demo-msb-events', authDomain: 'localhost', appId: 'demo' }
      : {
          apiKey: env.VITE_FIREBASE_API_KEY,
          authDomain: authDomain(),
          projectId: env.VITE_FIREBASE_PROJECT_ID,
          appId: env.VITE_FIREBASE_APP_ID,
        },
  );
  auth = getAuth(app);
  // Tickets and the scanner's ticket list are kept on the device so they open without signal. One tab holds that copy;
  // others use memory. (Sharing it between tabs broke when a phone paused the tab for a few minutes: on return the
  // database stopped with "INTERNAL ASSERTION FAILED" and the page showed "Something went wrong".)
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({}) }),
  });
  if (useEmulators) {
    const host = window.location.hostname || '127.0.0.1';
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
  } else if (env.VITE_RECAPTCHA_SITE_KEY) {
    // Bot protection: App Check with reCAPTCHA v3, loaded only when a site key is configured.
    void import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaV3Provider }) => {
      initializeAppCheck(app!, { provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    });
  }
}

export { app, auth, db };
