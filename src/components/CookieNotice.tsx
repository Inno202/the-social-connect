import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const KEY = 'msb-cookie-notice';

/** A one-time notice, not a consent choice: the site keeps only what it needs to work (sign-in, cart, saved tickets)
 *  and has no advertising or analytics. If anything optional is ever added, this must become a real opt-in and the
 *  Cookie policy must change in the same release. Shown at the top of the footer, so it never covers the page. */
export function CookieNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { setShow(localStorage.getItem(KEY) !== '1'); } catch { setShow(false); }
  }, []);
  if (!show) return null;
  return (
    <div className="border-b border-white/10">
      <div className="wrap py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-white/80 max-w-[70ch]">
          This site keeps only what it needs to work on your device: your sign-in, your cart and a copy of your tickets. No advertising or
          tracking. <Link to="/cookies" className="underline underline-offset-2 text-white hover:text-lime inline-flex min-h-[44px] items-center">Cookies</Link>
        </p>
        <button
          type="button"
          className="btn btn-outline-light shrink-0"
          onClick={() => { try { localStorage.setItem(KEY, '1'); } catch { /* blocked */ } setShow(false); }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}
