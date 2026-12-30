/**
 * Pull to refresh for the iPhone home-screen app (owner's request). Safari gives an app added to the home screen no
 * refresh at all: pulling the page down only showed a white band above the menu bar. Android's app has Chrome's own
 * pull to refresh, so this only runs on the iPhone (navigator.standalone) or in the browser tests.
 *
 * Pull down from the top of the page: a round button drops in under the menu bar and turns as you pull. Pull far
 * enough and it turns lime; let go and the page reloads (it shows the loading placeholders, not the opening screen).
 */
const PULL = 80; // how far to pull, in pixels, before letting go reloads

export function startPullRefresh() {
  const iphoneApp = (navigator as { standalone?: boolean }).standalone === true;
  if (!iphoneApp && !(window as { __msbPullTest?: boolean }).__msbPullTest) return;

  const el = document.createElement('div');
  el.className = 'pull-refresh';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';
  document.body.appendChild(el);

  let startY = -1;
  let pulled = 0;
  let busy = false;
  const draw = () => {
    const p = Math.min(pulled / PULL, 1);
    el.style.opacity = String(p);
    el.style.transform = `translateY(${-48 + p * 64}px) rotate(${p * 270}deg)`;
    el.classList.toggle('ready', p >= 1);
  };
  const blocked = () => window.scrollY > 0 || !!document.querySelector('dialog[open]') || document.documentElement.classList.contains('splash');

  window.addEventListener('touchstart', (e) => {
    if (busy || e.touches.length !== 1 || blocked()) { startY = -1; return; }
    startY = e.touches[0].clientY;
    pulled = 0;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (startY < 0 || busy) return;
    if (window.scrollY > 0) { startY = -1; pulled = 0; draw(); return; }
    pulled = Math.max(0, (e.touches[0].clientY - startY) * 0.6);
    draw();
  }, { passive: true });
  const end = () => {
    if (startY < 0 || busy) return;
    startY = -1;
    if (pulled >= PULL) {
      busy = true;
      el.classList.add('spin');
      el.style.transform = 'translateY(16px)';
      setTimeout(() => window.location.reload(), 250);
    } else {
      pulled = 0;
      el.style.transition = 'opacity .2s, transform .2s';
      draw();
      setTimeout(() => { el.style.transition = ''; }, 220);
    }
  };
  window.addEventListener('touchend', end, { passive: true });
  window.addEventListener('touchcancel', () => { startY = -1; pulled = 0; draw(); }, { passive: true });
}
