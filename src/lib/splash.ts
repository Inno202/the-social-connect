import { reloadOnce } from './updates';

/**
 * The installed app's opening screen (owner's request: like Nike's or Capitec's). When the app is opened from the
 * home screen, the black screen with the MSB logo stays up, with a filling bar, until the app is ready: the page and
 * its fonts loaded, nothing on screen still showing a loading placeholder, the pictures on screen drawn, and any new
 * version of the site downloaded (the page then reloads onto it underneath). It cannot be skipped.
 *
 * It stays at least 5 seconds and at most 10 (counted across that reload), so a weak signal or no signal at the gate
 * never locks anyone out of their tickets. It is not shown on a refresh (the loading placeholders cover that), nor in
 * a browser tab: the first script in <head> decides that before anything is drawn (vite.config.ts). The page only
 * reloads onto a new version while this screen is up, so the app never shows a page and then jumps back to it.
 */
export const SPLASH_MIN_MS = 5000;
export const SPLASH_MAX_MS = 10000;
const STARTED = 'msb-splash-started';

/** Something on screen is still a loading placeholder, or a picture on screen has not been drawn yet. */
function stillLoading() {
  const h = window.innerHeight;
  const onScreen = (el: Element) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < h && r.width > 0; };
  for (const el of document.querySelectorAll('#root .skeleton, #root .skeleton-logo')) if (onScreen(el)) return true;
  for (const img of document.querySelectorAll<HTMLImageElement>('#root img')) if (!img.complete && onScreen(img)) return true;
  return false;
}

/** Remembers when this app window was last on screen, so the next page load knows if it is a refresh or an opening. */
const LAST_SEEN = 'msb-last-seen';
function keepLastSeen() {
  const mark = () => { try { sessionStorage.setItem(LAST_SEEN, String(Date.now())); } catch { /* ignore */ } };
  // Only once the window has been on screen for 3 seconds: when the phone brings the app back and reloads it straight
  // away, that still counts as opening the app, while a refresh of a page you were looking at does not.
  let visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
  const settled = () => visibleSince > 0 && Date.now() - visibleSince >= 3000;
  setInterval(() => { if (settled()) mark(); }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') visibleSince = Date.now();
    else { if (settled()) mark(); visibleSince = 0; }
  });
}

export function startSplash() {
  keepLastSeen();
  const el = document.getElementById('splash');
  if (!el) return;

  const root = document.documentElement;
  // The first script in <head> decided before the first frame (vite.config.ts): the app is being opened (not on
  // screen in the last 30 seconds), or it is carrying on across the reload onto a new version.
  if (!root.classList.contains('splash')) { el.remove(); return; }
  let started = Date.now();
  try { started = Number(sessionStorage.getItem(STARTED)) || started; } catch { /* storage blocked */ }
  // Tidy the address: ?source=app only says the app was opened from the home screen.
  if (/[?&]source=app(&|$)/.test(location.search)) {
    const url = new URL(location.href);
    url.searchParams.delete('source');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  let loaded = false;
  let updating = false;
  let gone = false;
  const hide = () => {
    if (gone) return;
    gone = true;
    try { sessionStorage.removeItem(STARTED); } catch { /* ignore */ }
    el.classList.add('done');
    setTimeout(() => el.classList.add('out'), 300);
    setTimeout(() => { el.remove(); root.classList.remove('splash'); }, 700);
  };
  const check = () => {
    if (gone) return;
    const waited = Date.now() - started;
    if (waited >= SPLASH_MAX_MS || (loaded && !updating && waited >= SPLASH_MIN_MS && !stillLoading())) hide();
  };
  const tick = setInterval(() => { check(); if (gone) clearInterval(tick); }, 200);

  const whenLoaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => window.addEventListener('load', () => r(undefined), { once: true }));
  void Promise.all([whenLoaded, document.fonts?.ready]).then(() => { loaded = true; check(); });

  // Look for a new version now; if one is coming, wait for it and reload onto it while the splash is still up.
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !gone && reloadOnce()) return;
      updating = false;
      check();
    });
    void navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      const watch = (w: ServiceWorker | null) => {
        if (!w || !hadController) return;
        updating = true;
        w.addEventListener('statechange', () => { if (w.state === 'redundant') { updating = false; check(); } });
      };
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      reg.update().catch(() => undefined);
    });
  }
}
