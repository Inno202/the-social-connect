import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { SiteContentProvider } from './lib/content';
// Fonts are served from this site (not Google), latin letters only, so pages load faster and no visitor details go to a font host.
import './fonts.css';
import './index.css';
import { watchForStaleFiles } from './lib/updates';
import { startSplash } from './lib/splash';
import { startPullRefresh } from './lib/pullRefresh';
import { watchUnhandledErrors } from './lib/errorLog';
import { catchInstallPrompt } from './components/InstallOffer';

// Stop the site being framed by other sites where the host cannot send headers.
if (window.top !== window.self) {
  try { window.top!.location.href = window.self.location.href; } catch { document.body.innerHTML = ''; }
}

watchForStaleFiles();
startSplash();
startPullRefresh();
catchInstallPrompt();
watchUnhandledErrors();

const root = document.getElementById('root')!;
// Pre-rendered pages are replaced (not hydrated) so live data never fights the static copy. The static copy stays on
// screen (and its images keep loading) until React's first render swaps it out, so the page never flashes empty.
// "booting" (set first thing by the script in the page head) keeps page titles still while React swaps the static copy
// out; it is cleared on the first move to another page (Layout). Set here too in case that script did not run.
if (root.firstElementChild) document.documentElement.dataset.booting = '';
createRoot(root).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
      <AuthProvider>
        <SiteContentProvider>
          <App />
        </SiteContentProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => undefined);
  });
}
