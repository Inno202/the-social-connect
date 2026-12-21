import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, ShoppingBag, UserRound, X } from 'lucide-react';
import { Logo } from './Logo';
import { useCart } from '../lib/cart';
import { useAuth, can } from '../lib/auth';
import { phoneDigits, useSiteContent } from '../lib/content';
import { useBackClose } from './ui';
import { posterImg } from '../lib/data';
import { CookieNotice } from './CookieNotice';

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/events', label: 'Events' },
  { to: '/tickets', label: 'Tickets' },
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
 * Signed out: the nav, then a "Sign in" button on the far right.
 * Signed in: the nav, then the cart and profile icons on the far right.
 */
export function Header() {
  const cart = useCart();
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const { user, profile, ready } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useBackClose(open, () => setOpen(false));
  const links = [...NAV, ...(can.dashboard(profile?.role) ? [{ to: '/dashboard', label: 'Dashboard' }] : [])];
  const signInHref = `/account?next=${encodeURIComponent(loc.pathname.startsWith('/account') ? '/tickets' : loc.pathname)}`;

  return (
    <header className="bg-ink text-white sticky top-0 z-50">
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="wrap h-[68px] flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center min-h-[44px] shrink-0" aria-label="MSB Events home">
          <Logo className="h-10 w-auto" />
        </Link>
        <nav aria-label="Main" className="hidden xl:flex items-center">
          {links.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) => `px-3 min-h-[44px] inline-flex items-center text-sm font-semibold uppercase tracking-[0.12em] whitespace-nowrap ${isActive ? 'text-lime' : 'text-white/85 hover:text-lime'}`}
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1 shrink-0">
          {user ? (
            <>
              <Link to="/cart" className="icon-btn icon-btn-ghost-light relative" aria-label={count ? `Cart, ${count} item${count === 1 ? '' : 's'}` : 'Cart'}>
                <ShoppingBag aria-hidden />
                {count > 0 && (
                  <span className="absolute top-0.5 right-0 min-w-[20px] h-[20px] px-1 rounded-full bg-lime text-ink text-xs font-bold grid place-items-center num" aria-hidden>
                    {count}
                  </span>
                )}
              </Link>
              <Link to="/profile" className="icon-btn icon-btn-ghost-light" aria-label="Profile">
                <UserRound aria-hidden />
              </Link>
            </>
          ) : (
            ready && <Link to={signInHref} className="btn btn-accent">Sign in</Link>
          )}
          <button type="button" className="icon-btn icon-btn-ghost-light xl:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Main" className="xl:hidden border-t border-white/10">
          {/* Cart and profile stay as icons in the bar, so the menu lists pages only. */}
          <ul className="wrap py-2 divide-y divide-white/10">
            {links.map((n) => (
              <li key={n.to}>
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

const SOCIAL_LABEL = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', x: 'X', youtube: 'YouTube' } as const;

export function Footer() {
  const { partners, contact, socials } = useSiteContent();
  const social = (Object.keys(SOCIAL_LABEL) as (keyof typeof SOCIAL_LABEL)[]).filter((k) => socials[k]);
  return (
    <footer className="bg-ink text-white mt-20 md:mt-28">
      <CookieNotice />
      <div className="wrap py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <div className="sm:col-span-2 lg:col-span-1">
          <Logo className="h-11 w-auto" />
          <p className="mt-5 max-w-[34ch] text-white/75">Events from Matjhabeng, Welkom, in the Free State. More than 5 years of MSB Events.</p>
          <AgeNotice className="mt-5 text-white/75 max-w-[44ch]" />
        </div>
        <div>
          <h2 className="eyebrow text-lime">Explore</h2>
          <ul className="mt-4">
            {[['/events', 'Events'], ['/tickets', 'My tickets'], ['/news', 'News'], ['/gallery', 'Gallery'], ['/about', 'About'], ['/vendors', 'Become a vendor'], ['/contact', 'Contact']].map(([to, l]) => (
              <li key={to}><Link to={to} className="inline-flex min-h-[44px] min-w-[44px] items-center text-white/85 hover:text-lime">{l}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="eyebrow text-lime">Get in touch</h2>
          <ul className="mt-4 text-white/85">
            {contact.email && <li><a href={`mailto:${contact.email}`} className="inline-flex min-h-[44px] items-center hover:text-lime break-any">{contact.email}</a></li>}
            {contact.phone && <li><a href={`tel:+${phoneDigits(contact.phone)}`} className="inline-flex min-h-[44px] items-center hover:text-lime num">{contact.phone}</a></li>}
            {contact.whatsapp && <li><a href={`https://wa.me/${phoneDigits(contact.whatsapp)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center hover:text-lime">WhatsApp us</a></li>}
            <li><Link to="/contact" className="inline-flex min-h-[44px] items-center hover:text-lime">Send a message</Link></li>
            {social.map((k) => (
              <li key={k}><a href={socials[k]} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center hover:text-lime">{SOCIAL_LABEL[k]}</a></li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="eyebrow text-lime">Partners</h2>
          <ul className="mt-4 space-y-1.5 text-white/75 text-sm">
            {partners.map((p) => (
              <li key={p.name}>{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:text-lime underline-offset-2 hover:underline">{p.name}</a> : p.name}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="wrap py-4 flex flex-col sm:flex-row gap-2 sm:items-center justify-between text-sm text-white/70">
          <p>© {new Date().getFullYear()} MSB Events</p>
          <ul className="flex flex-wrap gap-x-2 -mx-2">
            {[['/terms', 'Terms'], ['/privacy', 'Privacy'], ['/cookies', 'Cookies']].map(([to, l]) => (
              <li key={to}><Link to={to} className="inline-flex min-h-[44px] items-center px-2 hover:text-lime">{l}</Link></li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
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
            className="absolute inset-0 -z-10 w-full h-full object-cover" style={{ objectPosition: position }} decoding="async" {...{ fetchpriority: 'high' }} />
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
