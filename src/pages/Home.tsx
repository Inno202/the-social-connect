import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Expand } from 'lucide-react';
import { HeroSlideshow } from '../components/HeroSlideshow';
import { EventCard, EventCardSkeleton } from '../components/EventCard';
import { CalendarRow } from '../components/CalendarRow';
import { PosterSkeleton, posterRatio, posterState, useImgLoaded } from '../components/Poster';
import { useEvents, useGallery, posterImg } from '../lib/data';
import { Countdown } from '../components/Countdown';
import { closesAt, filterEvents } from '../lib/eventState';
import { longDate } from '../lib/format';
import { saYear, splitHeading, useSiteContent } from '../lib/content';
import { PhotoViewer } from '../components/PhotoViewer';
import { useNews } from '../lib/news';
import { NewsCard } from './News';
import { useTitle } from '../lib/useTitle';
import { useMediaVersion } from '../lib/media';
import { photoCaption } from '../lib/gallery';

function SectionHead({ id, title, accent, to, linkLabel }: { id: string; title: string; accent: string; to?: string; linkLabel?: string }) {
  return (
    <div className="flex items-end justify-between gap-4 mb-8">
      <h2 id={id} className="t-section">
        {title} <span className="text-leaf">{accent}</span>
      </h2>
      {to && (
        <Link to={to} className="hidden sm:inline-flex btn btn-outline shrink-0">
          {linkLabel} <ArrowRight className="btn-arrow" aria-hidden />
        </Link>
      )}
    </div>
  );
}

/** The start of an event's description for the feature band: whole sentences up to about 220 characters. */
function excerpt(t: string, max = 220): string {
  const text = t.trim().replace(/\s+/g, ' ');
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf('. ');
  return end > 80 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

/** The feature band's picture, whole at its own shape; the faded-logo skeleton shows while an uploaded one loads. */
function BandImage({ src, alt, to, label }: { src: string; alt: string; to: string; label: string }) {
  const load = useImgLoaded();
  const state = posterState(src);
  const img = state === 'ready' ? posterImg(src) : state === 'none' ? posterImg('/posters/summer-blow-2026') : null;
  return (
    <Link to={to} className="order-1 md:order-2 frame relative group block w-full md:max-w-sm md:justify-self-end" aria-label={label}>
      {img ? (
        <>
          {!load.loaded && <PosterSkeleton backdrop />}
          <img ref={load.ref} onLoad={load.onLoad} src={img.src} srcSet={img.srcSet} sizes="(min-width: 768px) 384px, calc(100vw - 5rem)" width={img.width} height={img.height} alt={alt} loading="lazy" decoding="async" className="photo-zoom relative w-full h-auto block" />
        </>
      ) : (
        <PosterSkeleton ratio={posterRatio(src)} />
      )}
    </Link>
  );
}

export default function Home() {
  useMediaVersion(); // re-render when a photo stored in the database arrives
  useTitle('');
  const { events, loading } = useEvents({ placeholder: true });
  const gallery = useGallery(true);
  const { heroSlides, partners, calendars, feature } = useSiteContent();
  const news = useNews();
  // Teaser: four event photos (posters already show in the events grid above).
  const teaser = useMemo(() => {
    const all = gallery ?? [];
    const photos = all.filter((g) => g.src.includes('/photos/') || g.src.includes('/gallery/'));
    const pick = ['p-soulfulblow-2026-stage-day', 'p-festival-crowd-night-green', 'p-funwalk-2025-walkers-road', 'p-festival-performer-fist-night'];
    const chosen = pick.map((id) => photos.find((g) => g.id === id)).filter((g): g is NonNullable<typeof g> => !!g);
    return (chosen.length === 4 ? chosen : [...photos, ...all]).slice(0, 4);
  }, [gallery]);
  const upcoming = useMemo(() => (events ? filterEvents(events, 'upcoming') : []), [events]);
  // The soonest event that has not started yet (for the countdown).
  const next = useMemo(
    () => [...upcoming].filter((e) => e.status !== 'cancelled' && !e.timeTbc && new Date(e.startsAt).getTime() > Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0],
    [upcoming],
  );
  // The feature band: the event chosen in Site content while it is upcoming, otherwise the next one coming up.
  const open = upcoming.filter((e) => e.status !== 'cancelled');
  const featured = open.find((e) => e.id === feature.eventId) ?? open[0];
  const featuredPoster = featured && posterState(featured.poster) !== 'none' ? featured.poster : feature.image;
  const fHead = splitHeading(featured?.title ?? '');
  const fText = featured ? feature.eventText.trim() || excerpt(featured.description) : '';
  const noneHead = splitHeading(feature.heading);
  // The MSB calendar for this year (South African time), as set in Dashboard → Site content. From 1 January the new
  // year shows; until its calendar is set there, the section says it will be updated soon.
  const year = saYear();
  const cal = calendars.find((c) => c.year === year);
  const calendar = useMemo(() => {
    if (!cal || !events) return [];
    const order = new Map(cal.events.map((id, i) => [id, i]));
    return events
      .filter((e) => order.has(e.id) && saYear(Date.parse(e.startsAt)) === year)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || order.get(a.id)! - order.get(b.id)!);
  }, [cal, events, year]);
  const calPoster = cal?.poster ? posterImg(cal.poster) : null;
  const [posterOpen, setPosterOpen] = useState(false);
  // The gallery teaser opens its photos in the full-screen viewer; only "Open the gallery" goes to the gallery page.
  const [photoOpen, setPhotoOpen] = useState<number | null>(null);
  const teaserPhotos = teaser.map((g) => {
    const img = posterImg(g.src);
    return { src: img?.src ?? '', srcSet: img?.srcSet, alt: g.alt, caption: photoCaption(g) };
  });

  return (
    <>
      <HeroSlideshow slides={heroSlides} />

      <section className="wrap pt-10 md:pt-12" aria-labelledby="upcoming">
        <SectionHead id="upcoming" title="Upcoming" accent="events" to="/events" linkLabel="All events" />
        {next && (
          <Link to={`/events/${next.id}`} data-closes={Date.parse(next.startsAt)} className="tap-card panel p-4 sm:p-5 mb-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
            <span className="min-w-0 flex-1">
              <span className="eyebrow text-ink-soft block">Next up</span>
              <span className="t-card block mt-1 break-any">{next.title}</span>
            </span>
            <Countdown to={next.startsAt} label="Starts in" className="shrink-0 [&>p:first-child]:sr-only" />
          </Link>
        )}
        {/* Same grid as the gallery below: the posters are exactly the size of the gallery photos. */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-card-grid data-upcoming="no-upcoming">
          {loading && [0, 1, 2, 3].map((n) => <EventCardSkeleton key={n} compact />)}
          {upcoming.slice(0, 8).map((e) => <EventCard key={e.id} event={e} compact upcoming />)}
        </div>
        <p id="no-upcoming" hidden={loading || upcoming.length > 0} className="text-ink-soft prose-w">No events on sale right now. New dates are added here as soon as they are announced.</p>
        <Link to="/events" className="sm:hidden mt-6 btn btn-outline btn-block">All events <ArrowRight className="btn-arrow" aria-hidden /></Link>
      </section>

      <section className="wrap pt-20 md:pt-28" aria-labelledby="calendar">
        <SectionHead id="calendar" title="The MSB calendar" accent={String(year)} />
        {calendar.length > 0 && <CalendarRow events={calendar} />}
        {calPoster && calendar.length > 0 && (
          <button type="button" className="btn btn-outline mt-5" onClick={() => setPosterOpen(true)}>
            <Expand className="size-5" aria-hidden /> See the {year} calendar poster
          </button>
        )}
        {calPoster && calendar.length === 0 && (
          <button type="button" onClick={() => setPosterOpen(true)} className="tap-card zoomable group frame block w-full max-w-md relative" aria-label={`Open the MSB calendar ${year} poster`}>
            <img src={calPoster.src} srcSet={calPoster.srcSet} sizes="(min-width: 768px) 448px, 100vw" width={calPoster.width} height={calPoster.height} alt={`MSB calendar ${year} poster`} loading="lazy" decoding="async" className="photo-zoom w-full h-auto" />
            <span className="zoom-hint icon-btn icon-btn-glass absolute top-2 right-2" aria-hidden><Expand /></span>
          </button>
        )}
        {calendar.length === 0 && !calPoster && (
          <div className="panel p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="t-card">The {year} calendar will be updated soon.</p>
            <Link to="/events" className="btn btn-outline shrink-0">See all events <ArrowRight className="btn-arrow" aria-hidden /></Link>
          </div>
        )}
        {posterOpen && calPoster && (
          <PhotoViewer photos={[{ src: calPoster.src, srcSet: calPoster.srcSet, alt: `MSB calendar ${year} poster`, caption: `The MSB calendar ${year}` }]} index={0} onIndex={() => undefined} onClose={() => setPosterOpen(false)} />
        )}
      </section>

      {/* Feature: the next upcoming event with its poster, or (none coming up) the wording and picture set in Site
          content. Both are on the pre-built page; it hides the event once it is over, showing the other instead. */}
      <div data-upcoming="feature-none">
        {featured && (
          <section className="wrap pt-20 md:pt-28" aria-labelledby="feature-event" data-closes={closesAt(featured)}>
            <div className="band p-6 sm:p-10 md:p-12 grid gap-8 md:grid-cols-[1.3fr_1fr] items-center">
              <div className="min-w-0 order-2 md:order-1">
                <p className="eyebrow text-lime num">{longDate(featured.startsAt)}</p>
                <h2 id="feature-event" className="t-section mt-3 break-any">
                  {fHead[0]} <span className="text-lime">{fHead[1]}</span>
                </h2>
                {fText && <p className="mt-4 text-white/85 text-lg md:text-xl max-w-[30rem]">{fText}</p>}
                <div className="even-row [--even-min:11rem] mt-6">
                  <Link to={`/events/${featured.id}`} className="btn btn-accent">See event <ArrowRight className="btn-arrow" aria-hidden /></Link>
                  <Link to="/vendors" className="btn btn-outline-light">Become a vendor</Link>
                </div>
              </div>
              <BandImage src={featuredPoster} alt={`${featured.title} poster`} to={`/events/${featured.id}`} label={`See ${featured.title}`} />
            </div>
          </section>
        )}
      </div>
      <section id="feature-none" hidden={!!featured} className="wrap pt-20 md:pt-28" aria-labelledby="feature-none-h">
        <div className="band p-6 sm:p-10 md:p-12 grid gap-8 md:grid-cols-[1.3fr_1fr] items-center">
          <div className="min-w-0 order-2 md:order-1">
            <h2 id="feature-none-h" className="t-section break-any">
              {noneHead[0]} <span className="text-lime">{noneHead[1]}</span>
            </h2>
            {feature.text && <p className="mt-4 text-white/85 text-lg md:text-xl max-w-[30rem]">{feature.text}</p>}
            <div className="even-row [--even-min:11rem] mt-6">
              <Link to="/events" className="btn btn-accent">See events <ArrowRight className="btn-arrow" aria-hidden /></Link>
              <Link to="/vendors" className="btn btn-outline-light">Become a vendor</Link>
            </div>
          </div>
          <BandImage src={feature.image} alt={feature.heading} to="/events" label="See all events" />
        </div>
      </section>

      {news && news.length > 0 && (
        <section className="wrap pt-20 md:pt-28" aria-labelledby="news-teaser">
          <SectionHead id="news-teaser" title="Latest" accent="news" to="/news" linkLabel="All news" />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 items-stretch">
            {news.slice(0, 3).map((p) => <li key={p.id} className="min-w-0"><NewsCard post={p} /></li>)}
          </ul>
          <Link to="/news" className="sm:hidden mt-6 btn btn-outline btn-block">All news <ArrowRight className="btn-arrow" aria-hidden /></Link>
        </section>
      )}

      <section className="wrap pt-20 md:pt-28" aria-labelledby="gallery-teaser">
        <SectionHead id="gallery-teaser" title="The" accent="gallery" to="/gallery" linkLabel="Open the gallery" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {teaser.map((g, i) => {
            const img = posterImg(g.src);
            return (
              <button key={g.id} type="button" onClick={() => setPhotoOpen(i)} className="tap-card zoomable group frame aspect-square block relative" aria-label={`Open photo: ${g.alt || photoCaption(g)}`}>
                {img && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 768px) 25vw, 50vw" width={img.width} height={img.height} alt={g.alt} loading="lazy" decoding="async" className="photo-zoom w-full h-full object-cover" />}
                <span className="zoom-hint icon-btn icon-btn-glass absolute top-2 right-2" aria-hidden><Expand /></span>
              </button>
            );
          })}
          {!gallery && [0, 1, 2, 3].map((n) => <div key={n} className="aspect-square rounded-[var(--radius-xl)] bg-mist animate-pulse" />)}
        </div>
        <Link to="/gallery" className="sm:hidden mt-6 btn btn-outline btn-block">Open the gallery <ArrowRight className="btn-arrow" aria-hidden /></Link>
        {photoOpen !== null && teaserPhotos[photoOpen] && <PhotoViewer photos={teaserPhotos} index={photoOpen} onIndex={setPhotoOpen} onClose={() => setPhotoOpen(null)} />}
      </section>

      <section className="wrap pt-20 md:pt-28" aria-labelledby="partners">
        <h2 id="partners" className="t-section mb-6">Our <span className="text-leaf">partners</span></h2>
        <ul className="even-row [--even-min:9rem]">
          {partners.map((p) => (
            <li key={p.name} className="min-w-0">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line px-4 min-h-[44px] flex items-center justify-center text-center text-sm font-semibold hover:border-ink">{p.name}</a>
              ) : (
                <span className="rounded-full border border-line px-4 min-h-[44px] flex items-center justify-center text-center text-sm font-semibold">{p.name}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
