import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { auth, db } from '../../lib/firebase';
import { useEvents, useGallery, posterImg } from '../../lib/data';
import { DEFAULT_CONTENT, LIMITS, safeLink, saYear, useSiteContent, type HomeFeature, type SiteContent, type YearCalendar } from '../../lib/content';
import { filterEvents } from '../../lib/eventState';
import { checkImage, uploadImage, uploadsReady, place } from '../../lib/cloudinary';
import { longDate } from '../../lib/format';
import { CharCount, Spinner, confirmAction, toast } from '../../components/ui';
import { useUnsavedGuard } from '../../lib/useUnsavedGuard';
import { slideImg } from '../../components/HeroSlideshow';
import { logActivity } from '../../lib/activity';
import { useMediaVersion } from '../../lib/media';
import { HomeGalleryEditor } from './HomeGalleryEditor';

type Errors = Record<string, string>;
const emailOk = (v: string) => v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
const linkOk = (v: string) => v.trim() === '' || safeLink(v) !== '';

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** One labelled text field (input or textarea), with its error and a counter where the limit matters. */
function Field({ id, label, value, onChange, max, help, error, area, type = 'text', placeholder }: {
  id: string; label: string; value: string; onChange: (v: string) => void; max: number; help?: string; error?: string; area?: boolean; type?: string; placeholder?: string;
}) {
  const describe = error ? `${id}-err` : help ? `${id}-help` : undefined;
  const common = { id, className: 'field', value, maxLength: max, placeholder, 'aria-invalid': !!error, 'aria-describedby': describe };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="field-label">{label}</label>
      {area ? <textarea {...common} rows={4} onChange={(e) => onChange(e.target.value)} /> : <input {...common} type={type} onChange={(e) => onChange(e.target.value)} />}
      {error ? <p id={`${id}-err`} className="field-error">{error}</p> : help ? <p id={`${id}-help`} className="field-help">{help}</p> : null}
      {area && !error && <CharCount value={value} max={max} />}
    </div>
  );
}

/**
 * The MSB calendar for this year and next: which events it shows and an optional "save the dates" poster.
 * The home page shows the current year's (South African time); a year with nothing set says "will be updated soon".
 */
function CalendarEditor({ calendars, onChange }: { calendars: YearCalendar[]; onChange: (next: YearCalendar[]) => void }) {
  const { events } = useEvents({ includeDrafts: true });
  const thisYear = saYear();
  const [year, setYear] = useState(thisYear);
  const [uploading, setUploading] = useState(false);
  const cal = calendars.find((x) => x.year === year) ?? { year, events: [], poster: '' };
  const update = (patch: Partial<YearCalendar>) => {
    const next = { ...cal, ...patch };
    onChange([...calendars.filter((x) => x.year !== year), next].sort((a, b) => a.year - b.year));
  };
  const yearEvents = (events ?? [])
    .filter((e) => e.startsAt && saYear(Date.parse(e.startsAt)) === year)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const shown = yearEvents.filter((e) => cal.events.includes(e.id) && e.status !== 'draft').length;
  const poster = cal.poster ? posterImg(cal.poster) : null;

  async function upload(file: File) {
    const bad = checkImage(file);
    if (bad) return toast(bad, 'error');
    setUploading(true);
    try { update({ poster: await uploadImage(file, place.site('calendar')) }); toast('Poster added. Save changes to show it on the site.'); }
    catch (err) { toast((err as Error).message || 'The poster could not be uploaded.', 'error'); }
    finally { setUploading(false); }
  }

  return (
    <section className="panel p-6 space-y-5" aria-labelledby="sc-calendar">
      <h3 id="sc-calendar" className="t-card">MSB calendar</h3>
      <p className="text-sm text-ink-soft prose-w">
        On the home page as "The MSB calendar <span className="num">{thisYear}</span>". On 1 January the home page moves to the new year by itself and
        says the calendar will be updated soon until that year's calendar is set here, so you can set next year's ahead of time.
      </p>
      <div role="group" aria-label="Calendar year" className="even-row [--even-min:9rem] max-w-md" data-chips>
        {[thisYear, thisYear + 1].map((y) => (
          <button key={y} type="button" className="btn btn-chip num" aria-pressed={year === y} onClick={() => setYear(y)}>
            {y}{y === thisYear ? ' (this year)' : ''}
          </button>
        ))}
      </div>

      <fieldset className="space-y-2 min-w-0">
        <legend className="font-semibold">Events on the <span className="num">{year}</span> calendar</legend>
        <p className="field-help !mt-0">Tick the events to show, in date order. Drafts show on the site once they are published.</p>
        {!events && <div className="h-24 rounded-2xl bg-mist animate-pulse" />}
        {events && yearEvents.length === 0 && (
          <p className="rounded-2xl bg-mist p-4 text-ink-soft">No events dated <span className="num">{year}</span> yet. Add them in Dashboard → Events first.</p>
        )}
        {yearEvents.length > 0 && (
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {yearEvents.map((e) => {
              const on = cal.events.includes(e.id);
              return (
                <li key={e.id} className="px-4">
                  <label className="check-row py-2">
                    <input type="checkbox" className="check" checked={on} onChange={() => update({ events: on ? cal.events.filter((id) => id !== e.id) : [...cal.events, e.id].slice(0, LIMITS.calendarEvents) })} />
                    <span className="min-w-0">
                      <span className="font-semibold break-any">{e.title}</span>
                      <span className="block text-sm text-ink-soft num">
                        {longDate(e.startsAt)}{e.status === 'draft' ? ' · Draft' : e.status === 'cancelled' ? ' · Cancelled' : ''}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      <div className="space-y-3">
        <div>
          <p className="font-semibold">Calendar poster (optional)</p>
          <p className="field-help !mt-1">A "save the dates" poster for <span className="num">{year}</span>. Visitors can open it full screen from the calendar.</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="w-24 aspect-[4/5] shrink-0 rounded-xl overflow-hidden bg-mist grid place-items-center">
            {poster?.src ? <img src={poster.src} srcSet={poster.srcSet} sizes="96px" alt="" className="w-full h-full object-cover" /> : <span className="text-sm text-ink-soft">No poster</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="btn btn-outline" aria-disabled={!uploadsReady || uploading}>
              {uploading && <Spinner label="Uploading" />} {cal.poster ? 'Replace poster' : 'Upload poster'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!uploadsReady || uploading} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void upload(f); }} />
            </label>
            {cal.poster && <button type="button" className="btn btn-ghost text-danger" onClick={() => update({ poster: '' })}>Remove poster</button>}
          </div>
        </div>
      </div>

      <p className="rounded-2xl bg-mist p-4 text-sm" role="status">
        {shown > 0 || cal.poster
          ? <>For <span className="num">{year}</span> the home page shows {shown > 0 ? <><span className="num">{shown}</span> event{shown === 1 ? '' : 's'}</> : 'no events'}{cal.poster ? ' and the poster' : ''}.</>
          : <>Nothing is set for <span className="num">{year}</span>: the home page says "The <span className="num">{year}</span> calendar will be updated soon".</>}
      </p>
    </section>
  );
}

/**
 * The feature band on the home page, under the MSB calendar: the next upcoming event (or one chosen here), or, when
 * nothing is coming up, a heading, text and picture (the green Summer Blow logo unless another is uploaded).
 */
function FeatureEditor({ feature, onChange }: { feature: HomeFeature; onChange: (next: HomeFeature) => void }) {
  const { events } = useEvents();
  const [uploading, setUploading] = useState(false);
  const update = (patch: Partial<HomeFeature>) => onChange({ ...feature, ...patch });
  const upcoming = (events ? filterEvents(events, 'upcoming') : []).filter((e) => e.status !== 'cancelled');
  const shown = upcoming.find((e) => e.id === feature.eventId) ?? upcoming[0];
  const img = posterImg(feature.image);
  async function upload(file: File) {
    const bad = checkImage(file);
    if (bad) return toast(bad, 'error');
    setUploading(true);
    try { update({ image: await uploadImage(file, place.site('featured')) }); toast('Picture added. Save changes to show it on the site.'); }
    catch (err) { toast((err as Error).message || 'The picture could not be uploaded.', 'error'); }
    finally { setUploading(false); }
  }
  return (
    <section className="panel p-6 space-y-5" aria-labelledby="sc-feature">
      <h3 id="sc-feature" className="t-card">Featured event</h3>
      <p className="text-sm text-ink-soft prose-w">
        The large band on the home page, under the MSB calendar. It shows an upcoming event with its poster and a "See event" button. When no event
        is coming up, it shows the heading, text and picture below with a "See events" button.
      </p>
      <div className="min-w-0">
        <label htmlFor="f-event" className="field-label">Event to feature</label>
        <select id="f-event" className="field" value={feature.eventId} onChange={(e) => update({ eventId: e.target.value })} aria-describedby="f-event-help">
          <option value="">The next upcoming event (changes by itself)</option>
          {upcoming.map((e) => <option key={e.id} value={e.id}>{e.title} · {longDate(e.startsAt)}</option>)}
          {feature.eventId && !upcoming.some((e) => e.id === feature.eventId) && <option value={feature.eventId}>An event that is over (the next one shows instead)</option>}
        </select>
        <p id="f-event-help" className="field-help">A chosen event shows until it is over; then the next upcoming event shows.</p>
      </div>
      <Field id="f-etext" label="Text beside the event (optional)" value={feature.eventText} max={LIMITS.featureText} area help="Leave empty to use the start of the event's description." onChange={(v) => update({ eventText: v })} />

      <fieldset className="space-y-5 min-w-0">
        <legend className="font-semibold">When no event is coming up</legend>
        <Field id="f-heading" label="Heading" value={feature.heading} max={LIMITS.featureHeading} help="Its last word shows in lime." onChange={(v) => update({ heading: v })} />
        <Field id="f-text" label="Text (optional)" value={feature.text} max={LIMITS.featureText} area onChange={(v) => update({ text: v })} />
        <div className="space-y-3">
          <p className="font-semibold">Picture</p>
          <div className="flex items-center gap-4">
            <div className="w-24 aspect-[4/5] shrink-0 rounded-xl overflow-hidden bg-mist grid place-items-center">
              {img?.src ? <img src={img.src} srcSet={img.srcSet} sizes="96px" alt="" className="w-full h-full object-contain" /> : <span className="text-sm text-ink-soft">Loading</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="btn btn-outline" aria-disabled={!uploadsReady || uploading}>
                {uploading && <Spinner label="Uploading" />} Replace picture
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!uploadsReady || uploading} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void upload(f); }} />
              </label>
              {feature.image !== DEFAULT_CONTENT.feature.image && <button type="button" className="btn btn-ghost" onClick={() => update({ image: DEFAULT_CONTENT.feature.image })}>Use the Summer Blow logo</button>}
            </div>
          </div>
        </div>
      </fieldset>

      <p className="rounded-2xl bg-mist p-4 text-sm" role="status">
        {!events ? 'Checking the events…' : shown
          ? <>The home page now features <span className="font-semibold">{shown.title}</span> ({longDate(shown.startsAt)}).</>
          : <>No event is coming up, so the home page shows "{feature.heading || DEFAULT_CONTENT.feature.heading}" and the picture.</>}
      </p>
    </section>
  );
}

/** Dashboard → Site content: the wording, contact details, partners and home photos the public pages use. */
export default function SiteContentAdmin() {
  useMediaVersion(); // re-render when a photo stored in the database arrives
  const live = useSiteContent();
  const gallery = useGallery();
  const [c, setC] = useState<SiteContent>(live);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // Follow the saved copy until someone starts editing.
  useEffect(() => { if (!dirty) setC(live); }, [live, dirty]);
  const set = (next: SiteContent) => { setC(next); setDirty(true); };
  const photos = useMemo(() => (gallery ?? []).filter((g) => posterImg(g.src)), [gallery]);

  function validate(): Errors {
    const e: Errors = {};
    if (c.notice.on && !c.notice.text.trim()) e['n-text'] = 'Write the notice, or switch it off.';
    if (!linkOk(c.notice.link)) e['n-link'] = 'Use a full https:// link or a page on this site, such as /events.';
    if (c.notice.link.trim() && !c.notice.linkLabel.trim()) e['n-label'] = 'Name the link, for example "Get tickets".';
    if (!emailOk(c.contact.email.trim())) e['c-email'] = 'Check the email address.';
    if (c.contact.phone && !/^[0-9 +()-]{7,20}$/.test(c.contact.phone)) e['c-phone'] = 'Use digits, spaces and + only.';
    if (c.contact.whatsapp && !/^[0-9 +()-]{7,20}$/.test(c.contact.whatsapp)) e['c-wa'] = 'Use digits, spaces and + only.';
    (['facebook', 'instagram', 'tiktok', 'x', 'youtube'] as const).forEach((k) => { if (!linkOk(c.socials[k])) e[`s-${k}`] = 'Use the full https:// link.'; });
    if (!emailOk(c.company.infoOfficerEmail.trim())) e['co-ioe'] = 'Check the email address.';
    c.partners.forEach((p, i) => {
      if (!p.name.trim()) e[`p-name-${i}`] = 'Name the partner, or remove the row.';
      if (!linkOk(p.url)) e[`p-url-${i}`] = 'Use the full https:// link, or leave it empty.';
    });
    c.about.forEach((a, i) => { if (!a.heading.trim() || !a.body.trim()) e[`a-${i}`] = 'Give this section a heading and text, or remove it.'; });
    return e;
  }

  async function save() {
    const e = validate();
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) { document.getElementById(first)?.focus(); toast('Check the highlighted fields.', 'error'); return; }
    if (!db || !auth?.currentUser) return;
    setBusy(true);
    try {
      const trim = (v: string) => v.trim();
      const ref = doc(db, 'content', 'site');
      const data = {
        notice: { on: c.notice.on, text: trim(c.notice.text), link: safeLink(c.notice.link), linkLabel: trim(c.notice.linkLabel) },
        contact: { email: trim(c.contact.email), phone: trim(c.contact.phone), whatsapp: trim(c.contact.whatsapp), address: trim(c.contact.address), hours: trim(c.contact.hours) },
        socials: { facebook: safeLink(c.socials.facebook), instagram: safeLink(c.socials.instagram), tiktok: safeLink(c.socials.tiktok), x: safeLink(c.socials.x), youtube: safeLink(c.socials.youtube) },
        company: {
          legalName: trim(c.company.legalName), regNo: trim(c.company.regNo), address: trim(c.company.address),
          infoOfficer: trim(c.company.infoOfficer), infoOfficerEmail: trim(c.company.infoOfficerEmail),
          refundPolicy: trim(c.company.refundPolicy), retention: trim(c.company.retention),
        },
        about: c.about.map((a) => ({ heading: trim(a.heading), body: trim(a.body) })),
        partners: c.partners.map((p) => ({ name: trim(p.name), url: safeLink(p.url) })),
        heroSlides: c.heroSlides.map((h) => ({ src: h.src, alt: trim(h.alt), ...(h.position ? { position: h.position } : {}) })),
        // Newest years first; a year with nothing chosen is left out (the home page then says "updated soon").
        calendars: c.calendars
          .filter((x) => x.events.length || x.poster)
          .sort((a, b) => b.year - a.year)
          .slice(0, LIMITS.calendars)
          .map((x) => ({ year: x.year, events: x.events.slice(0, LIMITS.calendarEvents), poster: x.poster })),
        feature: {
          eventId: c.feature.eventId, eventText: trim(c.feature.eventText),
          heading: trim(c.feature.heading) || DEFAULT_CONTENT.feature.heading, text: trim(c.feature.text), image: c.feature.image || DEFAULT_CONTENT.feature.image,
        },
        updatedAt: serverTimestamp(),
        updatedBy: auth.currentUser.uid,
      };
      let leftOut = '';
      try {
        await setDoc(ref, data);
      } catch (err) {
        // Database rules from before a newer section refuse its field: save everything else (keeping what is already
        // stored for it), and say what is missing, so the rest of the page can still be saved.
        if ((err as { code?: string }).code !== 'permission-denied') throw err;
        const { feature: _f, ...noFeature } = data;
        try {
          await setDoc(ref, noFeature, { merge: true });
          leftOut = 'the featured event';
        } catch (err2) {
          if ((err2 as { code?: string }).code !== 'permission-denied') throw err2;
          const { calendars: _c, ...rest } = noFeature;
          await setDoc(ref, rest, { merge: true });
          leftOut = 'the MSB calendar and the featured event';
        }
      }
      await logActivity('Saved site content', 'Site content', leftOut ? `without ${leftOut}` : '');
      if (leftOut) {
        toast(`Saved, except ${leftOut}: the database rules need updating first (publish the latest firestore.rules).`, 'error');
      } else {
        setDirty(false);
        toast('Saved. The site shows it straight away.');
      }
    } catch {
      toast('The content could not be saved. Check that you are an admin and the database rules are published.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const slideOn = (src: string) => c.heroSlides.some((h) => h.src === src);
  const toggleSlide = (src: string, alt: string) => {
    if (slideOn(src)) set({ ...c, heroSlides: c.heroSlides.filter((h) => h.src !== src) });
    else if (c.heroSlides.length < LIMITS.slides) set({ ...c, heroSlides: [...c.heroSlides, { src, alt }] });
    else toast(`The slideshow takes up to ${LIMITS.slides} photos. Remove one first.`, 'error');
  };

  return (
    <div className="space-y-8 pb-28">
      <div>
        <h2 className="t-section">Site content</h2>
        <p className="text-ink-soft mt-1 prose-w">The wording, contact details, partners, the MSB calendar and home photos on the public pages. Empty fields are not shown on the site.</p>
      </div>

      <section className="panel p-6 space-y-5" aria-labelledby="sc-notice">
        <h3 id="sc-notice" className="t-card">Notice across the site</h3>
        <label className="check-row">
          <input type="checkbox" className="check" checked={c.notice.on} onChange={(e) => set({ ...c, notice: { ...c.notice, on: e.target.checked } })} />
          <span><span className="font-semibold">Show the notice</span><span className="block text-sm text-ink-soft">A bar under the menu on every page, for news such as "Summer Blow tickets on sale".</span></span>
        </label>
        <Field id="n-text" label="Notice" value={c.notice.text} max={LIMITS.notice} area onChange={(v) => set({ ...c, notice: { ...c.notice, text: v } })} error={errors['n-text']} />
        <div className="grid sm:grid-cols-2 gap-5 items-start">
          <Field id="n-link" label="Link (optional)" value={c.notice.link} max={LIMITS.link} placeholder="/events/summer-blow-2026" help="A page on this site or a full https:// link." onChange={(v) => set({ ...c, notice: { ...c.notice, link: v } })} error={errors['n-link']} />
          <Field id="n-label" label="Link text" value={c.notice.linkLabel} max={LIMITS.noticeLabel} placeholder="Get tickets" onChange={(v) => set({ ...c, notice: { ...c.notice, linkLabel: v } })} error={errors['n-label']} />
        </div>
      </section>

      <CalendarEditor calendars={c.calendars} onChange={(calendars) => set({ ...c, calendars })} />

      <FeatureEditor feature={c.feature} onChange={(feature) => set({ ...c, feature })} />

      <section className="panel p-6 space-y-5" aria-labelledby="sc-contact">
        <h3 id="sc-contact" className="t-card">Contact details</h3>
        <p className="text-sm text-ink-soft">Shown on the Contact page, in the footer and in the Terms and Privacy policy.</p>
        <div className="grid sm:grid-cols-2 gap-5 items-start">
          <Field id="c-email" label="Email" type="email" value={c.contact.email} max={LIMITS.email} onChange={(v) => set({ ...c, contact: { ...c.contact, email: v } })} error={errors['c-email']} />
          <Field id="c-phone" label="Phone" type="tel" value={c.contact.phone} max={LIMITS.phone} onChange={(v) => set({ ...c, contact: { ...c.contact, phone: v } })} error={errors['c-phone']} />
          <Field id="c-wa" label="WhatsApp number" type="tel" value={c.contact.whatsapp} max={LIMITS.phone} help="Opens a WhatsApp chat from the Contact page." onChange={(v) => set({ ...c, contact: { ...c.contact, whatsapp: v } })} error={errors['c-wa']} />
          <Field id="c-hours" label="Office hours" value={c.contact.hours} max={LIMITS.hours} placeholder="Mon to Fri, 09:00 to 17:00" onChange={(v) => set({ ...c, contact: { ...c.contact, hours: v } })} />
          <div className="sm:col-span-2"><Field id="c-address" label="Area or address" value={c.contact.address} max={LIMITS.address} onChange={(v) => set({ ...c, contact: { ...c.contact, address: v } })} /></div>
        </div>
      </section>

      <section className="panel p-6 space-y-5" aria-labelledby="sc-social">
        <h3 id="sc-social" className="t-card">Social media</h3>
        <div className="grid sm:grid-cols-2 gap-5 items-start">
          {(['facebook', 'instagram', 'tiktok', 'x', 'youtube'] as const).map((k) => (
            <Field key={k} id={`s-${k}`} label={k === 'x' ? 'X (Twitter)' : k === 'tiktok' ? 'TikTok' : k === 'youtube' ? 'YouTube' : k[0].toUpperCase() + k.slice(1)} type="url" value={c.socials[k]} max={LIMITS.link} placeholder="https://" onChange={(v) => set({ ...c, socials: { ...c.socials, [k]: v } })} error={errors[`s-${k}`]} />
          ))}
        </div>
      </section>

      <section className="panel p-6 space-y-5" aria-labelledby="sc-company">
        <h3 id="sc-company" className="t-card">Company details for the Terms and Privacy policy</h3>
        <p className="text-sm text-ink-soft">The law (POPIA) asks for these. Until they are filled in, the policies show what is still missing.</p>
        <div className="grid sm:grid-cols-2 gap-5 items-start">
          <Field id="co-name" label="Registered name" value={c.company.legalName} max={LIMITS.legalName} onChange={(v) => set({ ...c, company: { ...c.company, legalName: v } })} />
          <Field id="co-reg" label="Registration number" value={c.company.regNo} max={LIMITS.regNo} onChange={(v) => set({ ...c, company: { ...c.company, regNo: v } })} />
          <div className="sm:col-span-2"><Field id="co-address" label="Physical address" value={c.company.address} max={LIMITS.address} onChange={(v) => set({ ...c, company: { ...c.company, address: v } })} /></div>
          <Field id="co-io" label="Information Officer" value={c.company.infoOfficer} max={LIMITS.infoOfficer} onChange={(v) => set({ ...c, company: { ...c.company, infoOfficer: v } })} />
          <Field id="co-ioe" label="Information Officer email (privacy requests)" type="email" value={c.company.infoOfficerEmail} max={LIMITS.email} onChange={(v) => set({ ...c, company: { ...c.company, infoOfficerEmail: v } })} error={errors['co-ioe']} />
          <Field id="co-ret" label="How long ticket records are kept" value={c.company.retention} max={LIMITS.retention} placeholder="3 years after the event" onChange={(v) => set({ ...c, company: { ...c.company, retention: v } })} />
          <div className="sm:col-span-2"><Field id="co-refund" label="Refund policy" area value={c.company.refundPolicy} max={LIMITS.refundPolicy} onChange={(v) => set({ ...c, company: { ...c.company, refundPolicy: v } })} /></div>
        </div>
      </section>

      <section className="panel p-6 space-y-5" aria-labelledby="sc-about">
        <div className="flex items-center justify-between gap-3">
          <h3 id="sc-about" className="t-card">About page</h3>
          <button type="button" className="btn btn-outline shrink-0" disabled={c.about.length >= LIMITS.aboutSections} onClick={() => set({ ...c, about: [...c.about, { heading: '', body: '' }] })}><Plus className="size-5" aria-hidden /> Add section {c.about.length + 1}</button>
        </div>
        <ol className="space-y-4">
          {c.about.map((a, i) => (
            <li key={i} className="rounded-2xl bg-mist p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">Section {i + 1}</p>
                <div className="flex gap-1">
                  <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move section ${i + 1} up`} disabled={i === 0} onClick={() => set({ ...c, about: move(c.about, i, -1) })}><ArrowUp aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move section ${i + 1} down`} disabled={i === c.about.length - 1} onClick={() => set({ ...c, about: move(c.about, i, 1) })}><ArrowDown aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-danger" aria-label={`Remove section ${i + 1}`} onClick={() => set({ ...c, about: c.about.filter((_, k) => k !== i) })}><Trash2 aria-hidden /></button>
                </div>
              </div>
              <Field id={`a-${i}`} label="Heading" value={a.heading} max={LIMITS.aboutHeading} help="The last word shows in green." onChange={(v) => set({ ...c, about: c.about.map((x, k) => (k === i ? { ...x, heading: v } : x)) })} error={errors[`a-${i}`]} />
              <Field id={`a-body-${i}`} label="Text" area value={a.body} max={LIMITS.aboutBody} onChange={(v) => set({ ...c, about: c.about.map((x, k) => (k === i ? { ...x, body: v } : x)) })} />
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn-ghost" onClick={async () => { if (await confirmAction({ title: 'Use the original About text?', message: 'Your About sections are replaced by the original wording when you save.', confirmLabel: 'Use original' })) set({ ...c, about: DEFAULT_CONTENT.about }); }}>Use the original text</button>
      </section>

      <section className="panel p-6 space-y-5" aria-labelledby="sc-partners">
        <div className="flex items-center justify-between gap-3">
          <h3 id="sc-partners" className="t-card">Partners</h3>
          <button type="button" className="btn btn-outline shrink-0" disabled={c.partners.length >= LIMITS.partners} onClick={() => set({ ...c, partners: [...c.partners, { name: '', url: '' }] })}><Plus className="size-5" aria-hidden /> Add partner</button>
        </div>
        <p className="text-sm text-ink-soft">Shown on the home page and in the footer, in this order.</p>
        <ol className="space-y-3">
          {c.partners.map((p, i) => (
            <li key={i} className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-start">
              <Field id={`p-name-${i}`} label={`Partner ${i + 1}`} value={p.name} max={LIMITS.partnerName} onChange={(v) => set({ ...c, partners: c.partners.map((x, k) => (k === i ? { ...x, name: v } : x)) })} error={errors[`p-name-${i}`]} />
              <Field id={`p-url-${i}`} label="Website (optional)" type="url" value={p.url} max={LIMITS.link} placeholder="https://" onChange={(v) => set({ ...c, partners: c.partners.map((x, k) => (k === i ? { ...x, url: v } : x)) })} error={errors[`p-url-${i}`]} />
              <div className="flex gap-1 sm:pt-7">
                <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move partner ${i + 1} up`} disabled={i === 0} onClick={() => set({ ...c, partners: move(c.partners, i, -1) })}><ArrowUp aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move partner ${i + 1} down`} disabled={i === c.partners.length - 1} onClick={() => set({ ...c, partners: move(c.partners, i, 1) })}><ArrowDown aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-danger" aria-label={`Remove partner ${i + 1}`} onClick={() => set({ ...c, partners: c.partners.filter((_, k) => k !== i) })}><Trash2 aria-hidden /></button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel p-6 space-y-5" aria-labelledby="sc-slides">
        <div className="flex items-center justify-between gap-3">
          <h3 id="sc-slides" className="t-card">Home slideshow</h3>
          <span className="pill bg-ink text-lime num shrink-0">{c.heroSlides.length} of {LIMITS.slides}</span>
        </div>
        <p className="text-sm text-ink-soft">The slideshow plays these photos in this order. Tap a gallery photo below to add or remove it. Wide photos with the subject in the middle work best; add new photos in Dashboard → Gallery first.</p>
        {c.heroSlides.length > 0 && (
          <ol className="space-y-2" aria-label="Slideshow order">
            {c.heroSlides.map((h, i) => {
              const img = slideImg(h.src);
              return (
                <li key={h.src} className="flex items-stretch gap-3 rounded-2xl bg-mist p-2 min-w-0">
                  <div className="relative w-28 sm:w-36 aspect-video shrink-0 rounded-xl overflow-hidden bg-ink">
                    {img.src && <img src={img.src} srcSet={img.srcSet} sizes="144px" alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />}
                    <span className="absolute top-1 left-1 min-w-[26px] h-[26px] px-1 rounded-full bg-ink text-lime text-sm font-bold grid place-items-center num" aria-hidden>{i + 1}</span>
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
                    <p className="text-sm line-clamp-2 break-words"><span className="sr-only">Slide {i + 1}: </span>{h.alt || 'Photo'}</p>
                    <div className="flex -ml-2">
                      <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move slide ${i + 1} earlier`} disabled={i === 0} onClick={() => set({ ...c, heroSlides: move(c.heroSlides, i, -1) })}><ArrowUp aria-hidden /></button>
                      <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move slide ${i + 1} later`} disabled={i === c.heroSlides.length - 1} onClick={() => set({ ...c, heroSlides: move(c.heroSlides, i, 1) })}><ArrowDown aria-hidden /></button>
                      <button type="button" className="icon-btn icon-btn-danger" aria-label={`Remove slide ${i + 1}`} disabled={c.heroSlides.length === 1} onClick={() => set({ ...c, heroSlides: c.heroSlides.filter((_, k) => k !== i) })}><Trash2 aria-hidden /></button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="font-semibold">Add photos from the gallery</p>
        <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {photos.map((g) => {
            const img = posterImg(g.src)!;
            const on = slideOn(g.src);
            return (
              <li key={g.id}>
                <button type="button" aria-pressed={on} onClick={() => toggleSlide(g.src, g.alt)} className={`tap-card frame aspect-square relative block w-full ring-4 ${on ? 'ring-leaf' : 'ring-transparent'}`} aria-label={`${on ? 'Remove from' : 'Add to'} slideshow: ${g.alt}`}>
                  <img src={img.src} srcSet={img.srcSet} sizes="120px" alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
                  {on && <span className="absolute top-1 right-1 pill bg-leaf text-white num">{c.heroSlides.findIndex((h) => h.src === g.src) + 1}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-ghost" onClick={async () => { if (await confirmAction({ title: 'Use the original six photos?', message: 'Your slideshow is replaced by the original photos when you save.', confirmLabel: 'Use original' })) set({ ...c, heroSlides: DEFAULT_CONTENT.heroSlides }); }}>Use the original six photos</button>
      </section>

      <HomeGalleryEditor />

      <div className="fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur border-t border-line">
        <div className="wrap py-3 flex items-center justify-between gap-3">
          <p className="text-sm text-ink-soft">{dirty ? 'You have changes that are not saved yet.' : 'Everything is saved.'}</p>
          <button type="button" className="btn btn-primary shrink-0" disabled={busy || !dirty} onClick={save}>{busy && <Spinner label="Saving" />} Save changes</button>
        </div>
      </div>
    </div>
  );
}
