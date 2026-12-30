import { reloadOnce } from './updates';

/**
 * The installed app's splash (owner's request): the black screen with the MSB logo stays up while the app opens or
 * refreshes, so people do not see the page jump while it loads and updates. It shows only in the installed app
 * (see the styles in index.html); in a browser tab it is never drawn.
 *
 * It stays at least 5 seconds. If a new version of the site is downloading, it waits for that (the page then reloads
 * onto the new version under the splash) up to 10 seconds in all, counted across that reload. A tap skips it, so
 * nobody is kept waiting at the gate.
 */
export const SPLASH_MIN_MS = 5000;
export const SPLASH_MAX_MS = 10000;
const STARTED = 'msb-splash-started';

const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  || appTest();
/** The browser tests cannot pretend to be the installed app; they set this flag, and the splash then shows the same way. */
function appTest() {
  if (!(window as { __msbAppTest?: boolean }).__msbAppTest) return false;
  document.documentElement.setAttribute('data-app-test', '');
  return true;
}

export function startSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  if (!installed()) { el.remove(); return; }

  // Keep the first start time across an update reload, so the 10-second limit counts the whole wait.
  let started = Date.now();
  try {
    const kept = Number(sessionStorage.getItem(STARTED) || 0);
    if (kept && started - kept < SPLASH_MAX_MS) started = kept;
    sessionStorage.setItem(STARTED, String(started));
  } catch { /* storage blocked: count from now */ }

  let ready = false;
  let updating = false;
  let gone = false;
  const hide = () => {
    if (gone) return;
    gone = true;
    try { sessionStorage.removeItem(STARTED); } catch { /* ignore */ }
    el.classList.add('out');
    setTimeout(() => el.remove(), 450);
  };
  const check = () => {
    const waited = Date.now() - started;
    if (waited >= SPLASH_MAX_MS || (ready && !updating && waited >= SPLASH_MIN_MS)) hide();
  };
  el.addEventListener('click', hide);
  const tick = setInterval(() => { check(); if (gone) clearInterval(tick); }, 200);

  // Ready: the page has loaded (pictures included) and the fonts are in.
  const whenLoaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => window.addEventListener('load', () => r(undefined), { once: true }));
  void Promise.all([whenLoaded, document.fonts?.ready]).then(() => { ready = true; check(); });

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
