import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Share2 } from 'lucide-react';
import { Skeleton, toast } from '../components/ui';
import { PhotoViewer } from '../components/PhotoViewer';
import { Poster } from '../components/Poster';
import { useNews, useNewsPost, newsDate } from '../lib/news';
import { posterImg, useEvent } from '../lib/data';
import { isPast, priceFrom } from '../lib/eventState';
import { longDate, rands } from '../lib/format';
import { whatsappLink } from '../lib/calendar';
import { useMediaVersion } from '../lib/media';
import { useTitle } from '../lib/useTitle';
import { NewsCard } from './News';
import NotFound from './NotFound';

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3Z" /></svg>
);

/**
 * One news post, laid out like its card on the News page opened up: the cover as a large rounded header with the date
 * pill top right and the headline at its foot over a dark fade; tapping the photo shows it whole. Then the summary as
 * the opening line, the text, sharing, the linked event as a small card, and three more posts. Text is shown as text
 * only (paragraphs split on blank lines); no HTML is ever rendered.
 */
export default function NewsPost() {
  const { id } = useParams();
  const post = useNewsPost(id);
  const all = useNews();
  const { event } = useEvent(post?.eventId || undefined);
  const { state } = useLocation();
  const [open, setOpen] = useState(false);
  useMediaVersion();
  useTitle(post?.title ?? 'News');
  const more = useMemo(() => (all ?? []).filter((p) => p.id !== id).slice(0, 3), [all, id]);
  // "All news" goes back to the page of the list the reader came from (e.g. /news?page=2).
  const back = typeof (state as { back?: unknown } | null)?.back === 'string' && (state as { back: string }).back.startsWith('/news') ? (state as { back: string }).back : '/news';

  // Missing, or a draft the visitor may not read (the rules refuse it): not found.
  if (post === null) return <NotFound />;
  if (!post) {
    return (
      <div className="wrap max-w-5xl py-6 md:py-10 space-y-6" role="status" aria-label="Loading post">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="aspect-[4/5] sm:aspect-[16/9] max-h-[68svh] w-full rounded-[var(--radius-xl)]" />
        <div className="max-w-3xl space-y-3"><Skeleton className="h-6 w-3/4" /><Skeleton className="h-32" /></div>
      </div>
    );
  }
  const img = posterImg(post.cover);
  const date = newsDate(post.publishedAt);
  const paras = post.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const url = typeof window === 'undefined' ? '' : window.location.href.split('#')[0].split('?')[0];
  const price = event ? priceFrom(event, rands) : null;
  const eventPast = event ? isPast(event) : false;

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: post!.title, text: post!.summary || post!.title, url }); } catch { /* closed by the user */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast('Copy the link from the address bar to share it.', 'error'); }
  }

  return (
    <article className="wrap max-w-5xl py-6 md:py-10">
      <Link to={back} className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-ink-soft hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> All news</Link>
      {post.status === 'draft' && <p className="status-bar mt-3" role="status">Draft: only staff can see this post.</p>}

      <header className="frame relative mt-3 w-full aspect-[4/5] sm:aspect-[16/9] max-h-[68svh] min-h-[320px] bg-ink text-white" data-post-header>
        {img ? (
          <>
            <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1024px) 1024px, 100vw" width={img.width} height={img.height} alt={post.coverAlt || ''} className="absolute inset-0 w-full h-full object-cover" decoding="async" {...{ fetchpriority: 'high' }} />
            <button type="button" onClick={() => setOpen(true)} className="absolute inset-0 w-full h-full cursor-zoom-in focus-visible:outline-offset-[-4px]" aria-label="Show the whole photo" />
          </>
        ) : <span className="absolute inset-x-0 top-[28%] text-center display text-6xl text-lime" aria-hidden>MSB</span>}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-black/90 via-black/55 to-transparent" aria-hidden />
        {date && <p className="pointer-events-none absolute top-3 right-3 sm:top-4 sm:right-4 pill bg-ink/85 text-white num backdrop-blur-sm">{date}</p>}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 sm:p-8">
          <h1 className="display text-4xl sm:text-5xl md:text-6xl text-white break-any text-balance">{post.title}</h1>
        </div>
      </header>

      <div className="max-w-3xl">
        {post.summary && <p className="mt-8 text-xl md:text-2xl font-medium leading-snug text-ink">{post.summary}</p>}
        {paras.length > 0 && (
          <div className="mt-6 space-y-5 text-lg prose-w">
            {paras.map((p, i) => <p key={i} className="whitespace-pre-line break-any">{p}</p>)}
          </div>
        )}

        <section aria-label="Share this post" className="mt-10 even-row [--even-min:9rem]">
          <a href={whatsappLink(`${post.title}. ${url}`)} target="_blank" rel="noopener noreferrer" className="btn btn-outline"><WhatsAppIcon /> WhatsApp</a>
          <button type="button" className="btn btn-outline" onClick={share}><Share2 className="size-5" aria-hidden /> Share</button>
        </section>

        {event && (
          <section aria-labelledby="post-event" className="mt-12">
            <h2 id="post-event" className="eyebrow text-ink-soft">The event</h2>
            <Link to={`/events/${event.id}`} className="tap-card lift group panel mt-3 p-3 flex items-center gap-4 min-w-0" data-post-event>
              <span className="relative w-24 sm:w-28 aspect-[4/5] shrink-0 rounded-xl overflow-hidden bg-mist">
                <Poster event={event} sizes="112px" className="photo-zoom" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-leaf-deep num">{longDate(event.startsAt)}</span>
                <span className="block t-card mt-1 line-clamp-2 break-any">{event.title}</span>
                {price && !eventPast && <span className="block mt-1 text-sm font-bold num">{price}</span>}
                <span className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4 decoration-lime decoration-2">
                  {eventPast ? 'See the event' : 'Get tickets'} <ArrowRight className="btn-arrow size-4" aria-hidden />
                </span>
              </span>
            </Link>
          </section>
        )}
      </div>

      {more.length > 0 && (
        <section aria-labelledby="more-news" className="mt-16 md:mt-20">
          <div className="flex items-end justify-between gap-4">
            <h2 id="more-news" className="t-section">More <span className="text-leaf">news</span></h2>
            <Link to={back} className="hidden sm:inline-flex items-center gap-1.5 min-h-[44px] font-semibold">All news <ArrowRight className="btn-arrow size-4" aria-hidden /></Link>
          </div>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {more.map((p) => <li key={p.id} className="min-w-0"><NewsCard post={p} /></li>)}
          </ul>
          <Link to={back} className="sm:hidden mt-6 btn btn-outline btn-block">All news <ArrowRight className="btn-arrow" aria-hidden /></Link>
        </section>
      )}

      {open && img && <PhotoViewer photos={[{ src: img.src, srcSet: img.srcSet, alt: post.coverAlt || post.title, caption: post.coverAlt || undefined }]} index={0} onIndex={() => undefined} onClose={() => setOpen(false)} />}
    </article>
  );
}
