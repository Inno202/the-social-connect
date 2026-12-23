/**
 * Keeps open pages working across releases.
 *
 * Every release has new file names. A tab opened before a release still asks for the old files when it moves to
 * another page. The publish step keeps the previous release's files online (scripts/keep-previous-assets.mjs), and
 * this module reloads onto the new version if a page part still fails to load: once, never in a loop.
 */

const RELOADED_AT = 'msb-reloaded-at';

/** Errors that mean "this page's files are from an older release". */
export function isStaleFileError(err: unknown): boolean {
  const text = String((err as { message?: unknown })?.message ?? err ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch dynamically|ChunkLoadError|Unable to preload CSS/i.test(text);
}

/** The database client stopped itself (a known fault after a phone pauses the tab); only a reload brings it back. */
export function isDbStoppedError(err: unknown): boolean {
  const text = String((err as { message?: unknown })?.message ?? err ?? '');
  return /INTERNAL ASSERTION FAILED|AsyncQueue is already failed|Unexpected state/i.test(text);
}

/** Errors the page gets past by quietly loading itself again. */
export function isReloadFixable(err: unknown): boolean {
  return isStaleFileError(err) || isDbStoppedError(err);
}

/** Reload once; if the page already reloaded in the last 30 seconds, do nothing (no loops). */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch { /* storage blocked: reload anyway */ }
  window.location.reload();
  return true;
}

/** Vite fires this when a lazily loaded page part cannot be fetched (usually after a release). */
export function watchForStaleFiles() {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadOnce()) e.preventDefault();
  });
  // If the database client stops in the background, reload as soon as the page is looked at again (straight away if
  // it is on screen), instead of leaving a page whose live data has quietly frozen.
  const stopped = (err: unknown) => {
    if (!isDbStoppedError(err)) return;
    if (document.visibilityState === 'visible') reloadOnce();
    else document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reloadOnce(); }, { once: true });
  };
  window.addEventListener('error', (e) => stopped(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => stopped(e.reason));
}
