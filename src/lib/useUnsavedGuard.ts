import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { confirmAction } from '../components/ui';

/**
 * While a page has changes that are not saved: closing or reloading the tab gets the browser's own "Leave site?"
 * question, and following a link inside the site asks "Leave without saving?" first. (The phone's back button is
 * not covered: browsers do not let a page stop it.)
 */
export function useUnsavedGuard(dirty: boolean) {
  const nav = useNavigate();
  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      const path = (base && url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname) || '/';
      void confirmAction({
        title: 'Leave without saving?', message: 'Your changes on this page are not saved yet.', confirmLabel: 'Leave', cancelLabel: 'Stay', tone: 'danger',
      }).then((ok) => { if (ok) nav(path + url.search + url.hash); });
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, nav]);
}
