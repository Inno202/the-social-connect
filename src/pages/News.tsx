import { useEffect, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { Skeleton } from '../components/ui';
import { useNews, newsDate, type NewsPost } from '../lib/news';
import { posterImg } from '../lib/data';
import { useMediaVersion } from '../lib/media';
import { useTitle } from '../lib/useTitle';
import { pageFrom, pageNumbers } from '../lib/pages';

export const NEWS_PER_PAGE = 9;

/** One post as a photo card: the cover fills the card, the date sits in a pill at the top right and the headline at the
 *  foot of the photo over a dark fade (so it reads on bright photos too). Also used on the home page. */
export function NewsCard({ post }: { post: NewsPost }) {
  useMediaVersion();
  const img = posterImg(post.cover);
  const date = newsDate(post.publishedAt);
  // From the News list, the post's "All news" link returns to the same page of the list.
  const { pathname, search } = useLocation();
  return (
    <Link to={`/news/${post.id}`} state={pathname === '/news' ? { back: `/news${search}` } : undefined} className="tap-card lift group frame relative aspect-[4/5] lg:aspect-[5/6] bg-ink text-white" data-news-card>
      {img ? <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" width={img.width} height={img.height} alt={post.coverAlt || ''} className="photo-zoom absolute inset-0 w-full h-full object-cover" loading="lazy" decoding="async" />
        : <span className="absolute inset-x-0 top-[30%] text-center display text-5xl text-lime" aria-hidden>MSB</span>}
      <span className="absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-black/90 via-black/55 to-transparent" aria-hidden />
      {date && <span className="absolute top-3 right-3 pill bg-ink/85 text-white num backdrop-blur-sm">{date}</span>}
      <span className="absolute inset-x-0 bottom-0 p-5">
        <h2 className="t-card text-white break-any line-clamp-3 text-balance">{post.title}</h2>
      </span>
    </Link>
  );
}

/** Page numbers under a list, as links (?page=2) so the back button and shared links keep the page. */
function Pager({ page, total, to }: { page: number; total: number; to: (n: number) => string }) {
  if (total < 2) return null;
  const arrow = 'icon-btn icon-btn-ghost aria-disabled:opacity-30 aria-disabled:pointer-events-none';
  return (
    <nav aria-label="News pages" className="mt-10 flex flex-wrap items-center justify-center gap-1">
      <Link to={to(page - 1)} className={arrow} aria-label="Previous page" aria-disabled={page === 1 || undefined} tabIndex={page === 1 ? -1 : undefined}><ChevronLeft aria-hidden /></Link>
      {pageNumbers(page, total).map((n, i) =>
        n === '…' ? <span key={`gap-${i}`} className="w-8 text-center text-ink-soft" aria-hidden>…</span>
          : <Link key={n} to={to(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined}
              className={`icon-btn num font-semibold ${n === page ? 'bg-ink text-lime' : 'icon-btn-ghost'}`}>{n}</Link>,
      )}
      <Link to={to(page + 1)} className={arrow} aria-label="Next page" aria-disabled={page === total || undefined} tabIndex={page === total ? -1 : undefined}><ChevronRight aria-hidden /></Link>
    </nav>
  );
}

export default function News() {
  useTitle('News');
  const posts = useNews();
  const [params] = useSearchParams();
  const total = Math.ceil((posts?.length ?? 0) / NEWS_PER_PAGE);
  const page = pageFrom(params.get('page'), total);
  const shown = posts?.slice((page - 1) * NEWS_PER_PAGE, page * NEWS_PER_PAGE) ?? [];
  // Moving to another page starts at the top of the list, not wherever the page numbers were.
  const list = useRef<HTMLUListElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    list.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [page]);
  const to = (n: number) => (n <= 1 ? '/news' : `/news?page=${n}`);

  return (
    <>
      <PageHero title="News" photo="/photos/festival-performer-fist-night" position="center 40%" />
      <div className="wrap py-12 md:py-16">
        {!posts && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading news">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="aspect-[4/5] lg:aspect-[5/6] rounded-[var(--radius-xl)]" />)}
          </div>
        )}
        {posts && posts.length === 0 && (
          <div className="panel p-8 max-w-2xl">
            <h2 className="t-card">No news yet</h2>
            <p className="mt-2 text-ink-soft">Line-up drops, ticket releases and event updates appear here.</p>
            <Link to="/events" className="btn btn-primary mt-6">See upcoming events</Link>
          </div>
        )}
        {posts && posts.length > 0 && (
          <>
            <ul ref={list} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 scroll-mt-28" aria-label={total > 1 ? `News, page ${page} of ${total}` : 'News'}>
              {shown.map((p) => <li key={p.id} className="min-w-0"><NewsCard post={p} /></li>)}
            </ul>
            <Pager page={page} total={total} to={to} />
          </>
        )}
      </div>
    </>
  );
}
