import { Link } from 'react-router-dom';
import { PageHero } from '../components/Layout';
import { Skeleton } from '../components/ui';
import { useNews, newsDate, type NewsPost } from '../lib/news';
import { posterImg } from '../lib/data';
import { useMediaVersion } from '../lib/media';
import { useTitle } from '../lib/useTitle';

/** One post as a card: cover (whole picture), date, title and summary. Also used on the home page. */
export function NewsCard({ post }: { post: NewsPost }) {
  useMediaVersion();
  const img = posterImg(post.cover);
  return (
    <Link to={`/news/${post.id}`} className="tap-card lift panel overflow-hidden flex flex-col h-full">
      <div className="aspect-[16/10] bg-ink">
        {img ? <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" width={img.width} height={img.height} alt={post.coverAlt || post.title} className="w-full h-full object-cover" loading="lazy" decoding="async" />
          : <div className="w-full h-full grid place-items-center display text-3xl text-lime" aria-hidden>MSB</div>}
      </div>
      <div className="p-5 flex flex-col gap-2 flex-1">
        <p className="text-sm text-ink-soft num">{newsDate(post.publishedAt)}</p>
        <h2 className="t-card break-any">{post.title}</h2>
        {post.summary && <p className="text-ink-soft line-clamp-3">{post.summary}</p>}
        <span className="mt-auto pt-2 font-semibold underline underline-offset-4 decoration-lime decoration-2">Read more</span>
      </div>
    </Link>
  );
}

export default function News() {
  useTitle('News');
  const posts = useNews();
  return (
    <>
      <PageHero title="News" photo="/photos/festival-performer-fist-night" position="center 40%" />
      <div className="wrap py-12 md:py-16">
        {!posts && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading news"><Skeleton className="h-80" /><Skeleton className="h-80" /><Skeleton className="h-80" /></div>}
        {posts && posts.length === 0 && (
          <div className="panel p-8 max-w-2xl">
            <h2 className="t-card">No news yet</h2>
            <p className="mt-2 text-ink-soft">Line-up drops, ticket releases and event updates appear here.</p>
            <Link to="/events" className="btn btn-primary mt-6">See upcoming events</Link>
          </div>
        )}
        {posts && posts.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 items-stretch">
            {posts.map((p) => <li key={p.id} className="min-w-0"><NewsCard post={p} /></li>)}
          </ul>
        )}
      </div>
    </>
  );
}
