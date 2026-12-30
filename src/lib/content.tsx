import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { CALENDAR_2026, HERO_SLIDES, PARTNERS } from '../data/site';

/**
 * Site content that staff edit in Dashboard → Site content: one Firestore document, `content/site`.
 * Every field has a built-in default (today's wording), shown whenever the field was never saved or the database
 * cannot be reached. The build bakes the saved copy into the pre-rendered pages (scripts/prerender.mjs), and the
 * browser then follows the live copy, keeping one on the device for when there is no signal.
 * Who may save is decided by firestore.rules (super admins and admins), not by hiding the form.
 */

export interface SiteNotice { on: boolean; text: string; link: string; linkLabel: string }
export interface SiteContact { email: string; phone: string; whatsapp: string; address: string; hours: string }
export interface SiteSocials { facebook: string; instagram: string; tiktok: string; x: string; youtube: string }
export interface SiteCompany {
  legalName: string; regNo: string; address: string;
  infoOfficer: string; infoOfficerEmail: string;
  refundPolicy: string; retention: string;
}
export interface AboutSection { heading: string; body: string }
export interface Partner { name: string; url: string }
export interface HeroSlide { src: string; alt: string; position?: string }
/** One year's "MSB calendar" on the home page: events (shown in date order) and an optional "save the dates" poster. */
export interface YearCalendar { year: number; events: string[]; poster: string }
/**
 * The feature band on the home page, under the MSB calendar. It shows the next upcoming event (or the one chosen in
 * `eventId`, while it is still upcoming) with its poster and a "See event" button. With no upcoming event it shows
 * `heading`, `text` and `image` (the green Summer Blow logo unless another is chosen) and a "See events" button.
 * `eventText` replaces the event's own description in the band, when set.
 */
export interface HomeFeature { eventId: string; eventText: string; heading: string; text: string; image: string }

export interface SiteContent {
  notice: SiteNotice;
  contact: SiteContact;
  socials: SiteSocials;
  company: SiteCompany;
  about: AboutSection[];
  partners: Partner[];
  heroSlides: HeroSlide[];
  calendars: YearCalendar[];
  feature: HomeFeature;
}

export const LIMITS = {
  notice: 160, noticeLabel: 40, link: 200,
  email: 120, phone: 20, address: 200, hours: 120,
  legalName: 120, regNo: 40, infoOfficer: 80, refundPolicy: 3000, retention: 120,
  aboutHeading: 60, aboutBody: 1500, aboutSections: 8,
  partnerName: 60, partners: 24,
  slideAlt: 150, slides: 8,
  calendars: 3, calendarEvents: 24,
  featureHeading: 60, featureText: 300,
} as const;

export const DEFAULT_CONTENT: SiteContent = {
  notice: { on: false, text: '', link: '', linkLabel: '' },
  contact: { email: '', phone: '', whatsapp: '', address: 'Welkom, Free State', hours: '' },
  socials: { facebook: 'https://www.facebook.com/MatjhabengSummerBlow', instagram: '', tiktok: '', x: '', youtube: '' },
  company: { legalName: '', regNo: '', address: '', infoOfficer: '', infoOfficerEmail: '', refundPolicy: '', retention: '' },
  about: [
    {
      heading: 'From Matjhabeng',
      body: 'MSB Events is an events company from Matjhabeng, the municipality around Welkom in the Free State. We are the team behind Matjhabeng Spring Blow, Soulful Blow, Spin Blow and Summer Blow, the MSB Fun Walk & Family Day and MSB Comedy Night.',
    },
    {
      heading: 'More than 5 years',
      body: '2026 marks more than 5 years of MSB Events. In September 2024 the MSB Weekend brought Spring Blow, Soulful Blow, Spin Blow and MSB Comedy Night together over three days, with BET, MTV Base and Comedy Central as media partners.',
    },
    {
      heading: 'A Blow weekend',
      body: 'A Blow weekend runs back to back. In 2026, Spring Blow and Soulful Blow took over Robs Cricket Club in Riebeeckstad on 26 and 27 September, with gates open from 12:00. Spring Blow brings a long line-up of headline artists, local DJs and MCs; Soulful Blow brings soul, a spiritual group and the Golden Voice finalists. In the days before, activations around Welkom give away free tickets. In December, Summer Blow and a second Soulful Blow close the year.',
    },
    {
      heading: 'For the family too',
      body: 'The MSB Fun Walk & Family Day starts at the Clock Tower and finishes at Zuka Baloi Stadium, with registration for adults and children aged 5 to 13.',
    },
  ],
  partners: PARTNERS.map((name) => ({ name, url: '' })),
  heroSlides: HERO_SLIDES,
  calendars: [{ year: 2026, events: CALENDAR_2026, poster: '/posters/calendar-2026' }],
  feature: {
    eventId: '', eventText: '',
    heading: 'Matjhabeng Summer Blow',
    text: 'New dates, venues, line-ups and tickets are announced here first.',
    image: '/posters/summer-blow-2026',
  },
};

/** The year in South Africa (UTC+2, no daylight saving): the home page's calendar changes over at midnight on 1 January. */
export function saYear(now = Date.now()): number {
  return new Date(now + 2 * 3600e3).getUTCFullYear();
}

/** The current year in South Africa, kept current on a page left open over midnight on 1 January (checked each minute). */
export function useSaYear(): number {
  const [year, setYear] = useState(() => saYear());
  useEffect(() => {
    const t = window.setInterval(() => setYear(saYear()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return year;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const s = (v: unknown, max: number, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);

/** Only https links and the site's own paths are ever used as a link. */
export function safeLink(v: string): string {
  const t = v.trim();
  if (/^https:\/\/[^\s<>"]{3,200}$/.test(t)) return t;
  if (/^\/[A-Za-z0-9/_#?=&.-]*$/.test(t) && !t.startsWith('//')) return t;
  return '';
}
const safeEmail = (v: string) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) ? v.trim() : '');
const safeImage = (v: string) => (/^https:\/\/res\.cloudinary\.com\//.test(v) || /^\/(posters|photos|brand\/hero)\/[A-Za-z0-9._/-]+$/.test(v) || /^media\/[A-Za-z0-9]{20}$/.test(v) ? v : '');

/** Saved content merged over the defaults, field by field, with every value checked again before it is shown. */
export function mergeContent(raw: unknown): SiteContent {
  const d = DEFAULT_CONTENT;
  if (!isObj(raw)) return d;
  const n = isObj(raw.notice) ? raw.notice : {};
  const c = isObj(raw.contact) ? raw.contact : {};
  const so = isObj(raw.socials) ? raw.socials : {};
  const co = isObj(raw.company) ? raw.company : {};
  const about = Array.isArray(raw.about)
    ? raw.about.filter(isObj).map((a) => ({ heading: s(a.heading, LIMITS.aboutHeading), body: s(a.body, LIMITS.aboutBody) })).filter((a) => a.heading || a.body).slice(0, LIMITS.aboutSections)
    : null;
  const partners = Array.isArray(raw.partners)
    ? raw.partners.filter(isObj).map((p) => ({ name: s(p.name, LIMITS.partnerName).trim(), url: safeLink(s(p.url, LIMITS.link)) })).filter((p) => p.name).slice(0, LIMITS.partners)
    : null;
  const slides = Array.isArray(raw.heroSlides)
    ? raw.heroSlides.filter(isObj).map((h) => ({ src: safeImage(s(h.src, 300)), alt: s(h.alt, LIMITS.slideAlt), position: s(h.position, 30) || undefined })).filter((h) => h.src).slice(0, LIMITS.slides)
    : null;
  const calendars = Array.isArray(raw.calendars)
    ? raw.calendars.filter(isObj).map((cal) => ({
        year: Number.isInteger(cal.year) && (cal.year as number) >= 2020 && (cal.year as number) <= 2100 ? (cal.year as number) : 0,
        events: (Array.isArray(cal.events) ? cal.events : []).filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id)).slice(0, LIMITS.calendarEvents),
        poster: safeImage(s(cal.poster, 300)),
      })).filter((cal) => cal.year && (cal.events.length || cal.poster)).slice(0, LIMITS.calendars)
    : null;
  const f = isObj(raw.feature) ? raw.feature : null;
  const feature: HomeFeature = f
    ? {
        eventId: typeof f.eventId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(f.eventId) ? f.eventId : '',
        eventText: s(f.eventText, LIMITS.featureText),
        heading: s(f.heading, LIMITS.featureHeading).trim() || d.feature.heading,
        text: s(f.text, LIMITS.featureText),
        image: safeImage(s(f.image, 300)) || d.feature.image,
      }
    : d.feature;
  const social = (k: keyof SiteSocials) => (k in so ? safeLink(s(so[k], LIMITS.link)) : d.socials[k]);
  return {
    notice: { on: n.on === true, text: s(n.text, LIMITS.notice), link: safeLink(s(n.link, LIMITS.link)), linkLabel: s(n.linkLabel, LIMITS.noticeLabel) },
    contact: {
      email: safeEmail(s(c.email, LIMITS.email)),
      phone: s(c.phone, LIMITS.phone),
      whatsapp: s(c.whatsapp, LIMITS.phone),
      address: 'address' in c ? s(c.address, LIMITS.address) : d.contact.address,
      hours: s(c.hours, LIMITS.hours),
    },
    socials: { facebook: social('facebook'), instagram: social('instagram'), tiktok: social('tiktok'), x: social('x'), youtube: social('youtube') },
    company: {
      legalName: s(co.legalName, LIMITS.legalName), regNo: s(co.regNo, LIMITS.regNo), address: s(co.address, LIMITS.address),
      infoOfficer: s(co.infoOfficer, LIMITS.infoOfficer), infoOfficerEmail: safeEmail(s(co.infoOfficerEmail, LIMITS.email)),
      refundPolicy: s(co.refundPolicy, LIMITS.refundPolicy), retention: s(co.retention, LIMITS.retention),
    },
    about: about && about.length ? about : d.about,
    partners: partners ?? d.partners,
    heroSlides: slides && slides.length ? slides : d.heroSlides,
    calendars: calendars ?? d.calendars,
    feature,
  };
}

/** Phone number as a tel: / wa.me link (digits only, South African numbers given an international code). */
export function phoneDigits(v: string): string {
  const digits = v.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('0')) return `27${digits.slice(1)}`;
  return digits;
}

const CACHE = 'msb-content';
/** The copy baked into the page by the build, if any (a JSON data block, allowed by the page's security policy). */
function baked(): unknown {
  if (typeof document === 'undefined') return (globalThis as { __MSB_CONTENT__?: unknown }).__MSB_CONTENT__ ?? null;
  try {
    const el = document.getElementById('msb-content');
    return el?.textContent ? JSON.parse(el.textContent) : null;
  } catch { return null; }
}
function cached(): unknown {
  try { const v = localStorage.getItem(CACHE); return v ? JSON.parse(v) : null; } catch { return null; }
}

const Ctx = createContext<SiteContent>(DEFAULT_CONTENT);

export function SiteContentProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<SiteContent>(() => mergeContent(baked() ?? null));
  useEffect(() => {
    const c = cached();
    if (c && !baked()) setContent(mergeContent(c));
    if (!db) return;
    return onSnapshot(
      doc(db, 'content', 'site'),
      (d) => {
        const raw = d.exists() ? d.data() : null;
        setContent(mergeContent(raw));
        try { if (raw) localStorage.setItem(CACHE, JSON.stringify(raw)); else localStorage.removeItem(CACHE); } catch { /* storage full or blocked */ }
      },
      () => undefined,
    );
  }, []);
  return <Ctx.Provider value={content}>{children}</Ctx.Provider>;
}

export const useSiteContent = () => useContext(Ctx);

/** "Heading words" with the last word in the accent colour, as elsewhere on the site. */
export function splitHeading(h: string): [string, string] {
  const words = h.trim().split(/\s+/);
  const last = words.pop() ?? '';
  return [words.join(' '), last];
}
