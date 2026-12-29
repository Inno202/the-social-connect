import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Skeleton } from '../components/ui';
import { useNewsPost, newsDate } from '../lib/news';
import { posterImg, useEvent } from '../lib/data';
import { useMediaVersion } from '../lib/media';
import { useTitle } from '../lib/useTitle';
import NotFound from './NotFound';

/** One news post. Text is shown as text only (paragraphs split on blank lines); no HTML is ever rendered. */
export default function NewsPost() {
  const { id } = useParams();
  const post = useNewsPost(id);
  const { event } = useEvent(post?.eventId || undefined);
  useMediaVersion();
  useTitle(post?.title ?? 'News');
  // Missing, or a draft the visitor may not read (the rules refuse it): not found.
  if (post === null) return <NotFound />;
  if (!post) return <div className="wrap max-w-3xl py-10 space-y-4" role="status" aria-label="Loading post"><Skeleton className="h-10 w-2/3" /><Skeleton className="aspect-[16/9]" /><Skeleton className="h-40" /></div>;
  const img = posterImg(post.cover);
  const paras = post.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <article className="wrap max-w-3xl py-6 md:py-10">
      <Link to="/news" className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-ink-soft hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> All news</Link>
      {post.status === 'draft' && <p className="status-bar mt-3" role="status">Draft: only staff can see this post.</p>}
      <p className="mt-4 text-sm text-ink-soft num">{newsDate(post.publishedAt)}</p>
      <h1 className="display text-4xl sm:text-5xl text-leaf mt-2 break-any">{post.title}</h1>
      {post.summary && <p className="t-lead max-w-none mt-4">{post.summary}</p>}
      {img && (
        <figure className="frame mt-8">
          <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 768px) 768px, 100vw" width={img.width} height={img.height} alt={post.coverAlt || post.title} className="w-full h-auto block" />
        </figure>
      )}
      <div className="mt-8 space-y-5 text-lg prose-w">
        {paras.map((p, i) => <p key={i} className="whitespace-pre-line break-any">{p}</p>)}
      </div>
      {event && (
        <Link to={`/events/${event.id}`} className="btn btn-primary btn-lg mt-10">See {event.shortTitle || event.title} <ArrowRight className="btn-arrow text-lime" aria-hidden /></Link>
      )}
    </article>
  );
}
