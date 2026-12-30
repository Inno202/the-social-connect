import { reloadOnce } from './updates';

/**
 * The installed app's opening screen (owner's request: like Nike's or Capitec's). When the app is opened from the
 * home screen, the black screen with the MSB logo stays up, with a filling bar, until the app is ready: the page and
 * its fonts loaded, nothing on screen still showing a loading placeholder, the pictures on screen drawn, and any new
 * version of the site downloaded (the page then reloads onto it underneath). It cannot be skipped.
 *
 * It stays at least 5 seconds and at most 10 (counted across that reload), so a weak signal or no signal at the gate
 * never locks anyone out of their tickets. It is not shown on a refresh (the loading placeholders cover that), nor in
 * a browser tab (see the styles in index.html).
 */
export const SPLASH_MIN_MS = 5000;
export const SPLASH_MAX_MS = 10000;
const STARTED = 'msb-splash-started';

/** The browser tests cannot pretend to be the installed app; they set this flag, and the splash then shows the same way. */
function appTest() {
  if (!(window as { __msbAppTest?: boolean }).__msbAppTest) return false;
  document.documentElement.setAttribute('data-app-test', '');
  return true;
}
const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true || appTest();

function isRefresh() {
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === 'reload';
}

/** Something on screen is still a loading placeholder, or a picture on screen has not been drawn yet. */
function stillLoading() {
  const h = window.innerHeight;
  const onScreen = (el: Element) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < h && r.width > 0; };
  for (const el of document.querySelectorAll('#root .skeleton, #root .skeleton-logo')) if (onScreen(el)) return true;
  for (const img of document.querySelectorAll<HTMLImageElement>('#root img')) if (!img.complete && onScreen(img)) return true;
  return false;
}

export function startSplash() {
  const el = document.getElementById('splash');
  if (!el) return;

  // Carry on across the reload onto a new version; otherwise a refresh shows no splash.
  let started = Date.now();
  let carried = false;
  try {
    const kept = Number(sessionStorage.getItem(STARTED) || 0);
    if (kept && started - kept < SPLASH_MAX_MS) { started = kept; carried = true; }
  } catch { /* storage blocked */ }
  if (!installed() || (isRefresh() && !carried)) { el.remove(); return; }
  try { sessionStorage.setItem(STARTED, String(started)); } catch { /* count from now */ }

  let loaded = false;
  let updating = false;
  let gone = false;
  const hide = () => {
    if (gone) return;
    gone = true;
    try { sessionStorage.removeItem(STARTED); } catch { /* ignore */ }
    el.classList.add('done');
    setTimeout(() => el.classList.add('out'), 300);
    setTimeout(() => el.remove(), 700);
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
