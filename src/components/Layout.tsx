import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Menu, ShoppingBag, UserRound, X } from 'lucide-react';
import { Logo } from './Logo';
import { useCart } from '../lib/cart';
import { useAuth, can, authHint, SIGN_OUT_QUESTION } from '../lib/auth';
import { phoneDigits, useSiteContent } from '../lib/content';
import { confirmAction, toast, useBackClose } from './ui';
import { posterImg } from '../lib/data';
import { CookieNotice } from './CookieNotice';

/** `signedIn`: only shown to signed-in visitors (signed out, "Tickets" read like a way to buy them). */
const NAV: { to: string; label: string; signedIn?: boolean }[] = [
  { to: '/', label: 'Home' },
  { to: '/events', label: 'Events' },
  { to: '/tickets', label: 'Ticket history', signedIn: true },
  { to: '/news', label: 'News' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/about', label: 'About' },
  { to: '/vendors', label: 'Become a vendor' },
  { to: '/contact', label: 'Contact' },
];

/** The site-wide notice staff switch on in Dashboard → Site content (under the menu, on every page). */
function NoticeBar() {
  const { notice } = useSiteContent();
  if (!notice.on || !notice.text) return null;
  const internal = notice.link.startsWith('/');
  return (
    <div className="bg-lime text-ink" role="region" aria-label="Notice">
      <div className="wrap py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm font-semibold">
        <p className="break-any">{notice.text}</p>
        {notice.link && notice.linkLabel && (internal
          ? <Link to={notice.link} className="underline underline-offset-2 inline-flex min-h-[44px] items-center">{notice.linkLabel}</Link>
          : <a href={notice.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 inline-flex min-h-[44px] items-center">{notice.linkLabel}</a>)}
      </div>
    </div>
  );
}

/**
 * Signed out: "Sign in" is a menu item (the last one in the phone menu; a plain link at the far right on desktop).
 * Signed in: the cart and profile icons on the far right, lit up on their own pages.
 * Until Firebase answers (the first moment after a refresh), the last known state on this device decides, so a
 * signed-in visitor never sees "Sign in" flash. The pre-built pages carry every version of these buttons and show the
 * right one from the first frame (index.html reads the same hint into data-auth; see .auth-* in index.css).
 */
export function Header() {
  const cart = useCart();
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const { user, profile, ready, signOut } = useAuth();
  const navigate = useNavigate();
  const [hint] = useState(authHint);
  const prebuilt = typeof window === 'undefined';
  const signedIn = user ? true : ready ? false : !!hint;
  const staff = profile ? can.dashboard(profile.role) : !ready && hint === 'staff';
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useBackClose(open, () => setOpen(false));
  const links = [
    ...NAV.filter((n) => !n.signedIn || signedIn || prebuilt).map((n) => ({ ...n, only: n.signedIn && prebuilt ? 'auth-in' : '' })),
    ...(staff || prebuilt ? [{ to: '/dashboard', label: 'Dashboard', only: prebuilt ? 'auth-staff' : '' }] : []),
  ];
  const signInHref = `/account?next=${encodeURIComponent(loc.pathname.startsWith('/account') ? '/tickets' : loc.pathname)}`;
  const onCart = /^\/(cart|checkout)(\/|$)/.test(loc.pathname);
  const onProfile = /^\/profile(\/|$)/.test(loc.pathname);

  return (
    <header className="bg-ink text-white sticky top-0 z-50">
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="wrap h-[68px] flex items-center justify-between gap-3">
        <Link
          to="/"
          className="flex items-center min-h-[44px] shrink-0"
          aria-label="MSB Events home"
          // Already on Home: the logo reloads it from the top (the iPhone app has no other way to refresh).
          onClick={(e) => { if (loc.pathname === '/') { e.preventDefault(); window.scrollTo(0, 0); window.location.reload(); } }}
        >
          <Logo className="h-7 sm:h-8 w-auto" />
        </Link>
        <nav aria-label="Main" className="hidden xl:flex items-center">
          {links.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) => `px-3 min-h-[44px] inline-flex items-center text-sm font-semibold uppercase tracking-[0.12em] whitespace-nowrap ${isActive ? 'text-lime' : 'text-white/85 hover:text-lime'} ${n.only}`}
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        {/* Fixed width on desktop, so the menu in the middle never shifts when these buttons appear. */}
        <div className="flex items-center justify-end gap-1 shrink-0 xl:min-w-[92px]">
          {(signedIn || prebuilt) && (
            <>
              <Link
                to="/cart"
                className={`icon-btn icon-btn-ghost-light header-icon relative ${prebuilt ? 'auth-in' : ''}`}
                aria-current={onCart ? 'page' : undefined}
                aria-label={count ? `Cart, ${count} item${count === 1 ? '' : 's'}` : 'Cart'}
              >
                <ShoppingBag aria-hidden />
                {count > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-lime text-ink text-xs font-bold grid place-items-center num ring-2 ring-ink" aria-hidden>
                    {count}
                  </span>
                )}
              </Link>
              <Link to="/profile" className={`icon-btn icon-btn-ghost-light header-icon ${prebuilt ? 'auth-in' : ''}`} aria-current={onProfile ? 'page' : undefined} aria-label="Profile">
                <UserRound aria-hidden />
              </Link>
            </>
          )}
          {(!signedIn || prebuilt) && (
            <Link to={signInHref} className={`hidden xl:inline-flex px-3 min-h-[44px] items-center text-sm font-semibold uppercase tracking-[0.12em] whitespace-nowrap text-lime hover:text-white ${prebuilt ? 'auth-out' : ''}`}>
              Sign in
            </Link>
          )}
          <button type="button" className="icon-btn icon-btn-ghost-light xl:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Main" className="xl:hidden border-t border-white/10">
          {/* Cart and profile stay as icons in the bar; the menu ends with Sign in, or Sign out once signed in. */}
          <ul className="wrap py-2 divide-y divide-white/10">
            {links.map((n) => (
              <li key={n.to} className={n.only}>
                <NavLink
                  to={n.to}
                  end={n.to === '/'}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-3 min-h-[52px] text-sm font-semibold uppercase tracking-[0.16em] transition-colors ${isActive ? 'text-lime' : 'text-white/80 hover:text-white'}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span>{n.label}</span>
                      {isActive && <span className="size-1.5 rounded-full bg-lime" aria-hidden />}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
            {!signedIn && (
              <li>
                <Link to={signInHref} className="flex items-center justify-between gap-3 min-h-[52px] text-sm font-semibold uppercase tracking-[0.16em] text-lime hover:text-white">
                  <span>Sign in</span>
                  <LogIn className="size-5" aria-hidden />
                </Link>
              </li>
            )}
            {signedIn && (
              <li>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 min-h-[52px] text-sm font-semibold uppercase tracking-[0.16em] text-white/80 hover:text-white transition-colors"
                  onClick={async () => {
                    setOpen(false);
                    if (!(await confirmAction({ ...SIGN_OUT_QUESTION, tone: 'normal' }))) return;
                    await signOut();
                    navigate('/');
                    toast('You are signed out', 'info');
                  }}
                >
                  <span>Sign out</span>
                  <LogOut className="size-5" aria-hidden />
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}

export function AgeNotice({ className = '' }: { className?: string }) {
  return (
    <p className={`text-sm ${className}`}>
      <strong className="font-bold">No under 18s.</strong> Drink responsibly. Alcohol is not for sale to persons under 18.
    </p>
  );
}

/** Brand marks drawn inline (no requests to other sites). */
const SOCIAL_ICONS = {
  facebook: <path d="M14 8.5V7c0-.7.3-1 1-1h1.5V3H14c-2.4 0-3.5 1.5-3.5 3.6v1.9H8.5V11.5h2V21h3.5v-9.5h2.3l.4-3H14z" />,
  instagram: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="12" r="3.8" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="17.2" cy="6.8" r="1.1" /></>,
  tiktok: <path d="M16.6 3c.4 2.1 1.6 3.4 3.7 3.6v3.1c-1.4.1-2.6-.3-3.7-1v6.1c0 3.6-2.9 5.7-5.7 5.7a5.6 5.6 0 0 1-1-11.2v3.2a2.5 2.5 0 1 0 2 2.5V3h4.7z" />,
  x: <path d="M17.8 3h3.2l-7 8 8.2 10.9h-6.4l-5-6.6-5.8 6.6H1.8l7.5-8.6L1.4 3h6.6l4.5 6 5.3-6zm-1.1 17h1.8L7.4 4.9H5.5L16.7 20z" />,
  youtube: <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.3 5 12 5 12 5s-6.3 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.7 19 12 19 12 19s6.3 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3L10 15z" />,
} as const;
const SOCIAL_LABEL = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', x: 'X', youtube: 'YouTube' } as const;

/** Footer in the TMF NCE style: centred logo, the pages in one row, contact details on one line, round social
 *  icons, the age notice, then a thin bar with the copyright, "Back to top" and the policies. */
export function Footer() {
  const { contact, socials } = useSiteContent();
  const social = (Object.keys(SOCIAL_LABEL) as (keyof typeof SOCIAL_LABEL)[]).filter((k) => socials[k]);
  const reach = [
    contact.phone && <a key="p" href={`tel:+${phoneDigits(contact.phone)}`} className="num">{contact.phone}</a>,
    contact.email && <a key="e" href={`mailto:${contact.email}`} className="break-any">{contact.email}</a>,
    contact.whatsapp && <a key="w" href={`https://wa.me/${phoneDigits(contact.whatsapp)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>,
    contact.address && <span key="a">{contact.address}</span>,
  ].filter(Boolean);
  return (
    <footer className="bg-ink text-white/80 mt-20 md:mt-28">
      <CookieNotice />
      <div className="wrap flex flex-col items-center text-center gap-7 pt-16 pb-12 md:pt-20">
        <Link to="/" className="inline-flex min-h-[44px] items-center" aria-label="MSB Events home"><Logo className="h-10 w-auto" /></Link>
        <ul className="flex flex-wrap justify-center gap-x-7 max-w-5xl">
          {NAV.filter((n) => !n.signedIn).map((n) => (
            <li key={n.to}><Link to={n.to} className="footer-link">{n.label}</Link></li>
          ))}
        </ul>
        {reach.length > 0 && (
          <p className="flex flex-wrap justify-center items-center gap-x-3 text-sm [&_a]:min-h-[44px] [&_a]:inline-flex [&_a]:items-center [&_a:hover]:text-lime">
            {reach.map((c, i) => (
              <span key={i} className="inline-flex items-center gap-3">{i > 0 && <span aria-hidden className="text-white/30">·</span>}{c}</span>
            ))}
          </p>
        )}
        {social.length > 0 && (
          <ul className="flex justify-center gap-2">
            {social.map((k) => (
              <li key={k}>
                <a href={socials[k]} target="_blank" rel="noopener noreferrer" aria-label={SOCIAL_LABEL[k]} className="size-[44px] inline-flex items-center justify-center rounded-full border border-white/20 text-white hover:bg-lime hover:border-lime hover:text-ink transition-colors">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>{SOCIAL_ICONS[k]}</svg>
                </a>
              </li>
            ))}
          </ul>
        )}
        <AgeNotice className="text-white/70 max-w-[60ch]" />
      </div>
      <div className="border-t border-white/10">
        <div className="wrap grid gap-1 justify-items-center text-center text-sm text-white/60 py-5 md:grid-cols-[1fr_auto_1fr] md:items-center">
          <p className="md:justify-self-start order-2 md:order-none">© <span className="num">{new Date().getFullYear()}</span> MSB Events</p>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="font-semibold uppercase tracking-[0.12em] text-white/85 hover:text-lime min-h-[44px] px-2 order-1 md:order-none">Back to top</button>
          <ul className="flex gap-5 md:justify-self-end order-3 md:order-none">
            {[['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/cookies', 'Cookies']].map(([to, l]) => (
              <li key={to}><Link to={to} className="min-h-[44px] min-w-[44px] justify-center inline-flex items-center hover:text-lime hover:underline">{l}</Link></li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const firstPage = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    // From the second page on, page titles rise in again (a refresh skips it: the pre-built page already did).
    if (firstPage.current) firstPage.current = false;
    else delete document.documentElement.dataset.booting;
  }, [pathname]);
  return (
    <div className="min-h-dvh flex flex-col">
      <Header />
      <NoticeBar />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}

/** Inner page header: a rounded black band with the title at its foot, last word in lime. Title only. */
/** Page title band with an event photo behind it (darkened so the title always reads). */
export function PageHero({ title, photo = '/photos/festival-crowd-night-green', position = 'center' }: { title: string; photo?: string; position?: string }) {
  const words = title.split(' ');
  const last = words.pop();
  const img = posterImg(photo);
  return (
    <div className="px-3 sm:px-4 pt-3 sm:pt-4">
      <div className="band relative isolate flex flex-col justify-end px-6 sm:px-10 pb-8 sm:pb-10 h-[calc(100svh-230px)] min-h-[300px] max-h-[760px]">
        {img && (
          <img src={img.src} srcSet={img.srcSet} sizes="100vw" width={img.width} height={img.height} alt="" aria-hidden
            className="absolute inset-0 -z-10 w-full h-full object-cover" style={{ objectPosition: position }} decoding="sync" {...{ fetchpriority: 'high' }} />
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/70 to-ink/25" aria-hidden />
        <h1 className="t-hero hero-rise w-full max-w-7xl mx-auto">
          <span className="block">{words.join(' ')}{words.length ? ' ' : ''}<span className="text-lime">{last}</span></span>
        </h1>
      </div>
    </div>
  );
}

/** A plain page title (404, sign in) with an optional eyebrow. */
export function PlainTitle({ title, eyebrow }: { title: string; eyebrow?: string }) {
  const words = title.split(' ');
  const last = words.pop();
  return (
    <div>
      {eyebrow && <p className="eyebrow text-ink-soft mb-3">{eyebrow}</p>}
      <h1 className="t-title">{words.join(' ')}{words.length ? ' ' : ''}<span className="text-leaf">{last}</span></h1>
    </div>
  );
}
