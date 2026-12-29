import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { StatusPill } from '../../components/StatusPill';
import { Poster } from '../../components/Poster';
import { db } from '../../lib/firebase';
import { newsDate, newestFirst, toNews, type NewsPost } from '../../lib/news';
import { useMediaVersion } from '../../lib/media';
import { Skeleton, confirmAction, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';

export default function NewsAdmin() {
  const [posts, setPosts] = useState<(NewsPost & { createdAt?: Timestamp })[] | null>(null);
  useMediaVersion();
  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, 'news'), (s) => setPosts(s.docs.map((d) => ({ ...toNews(d.id, d.data({ serverTimestamps: 'estimate' })), createdAt: d.data().createdAt })).sort((a, b) => (a.status === b.status ? newestFirst(a, b) : a.status === 'draft' ? -1 : 1))), () => setPosts([]));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="t-section">News</h2>
        <Link to="new" className="btn btn-primary shrink-0">New post</Link>
      </div>
      <p className="text-ink-soft prose-w">Posts appear on the News page and on the home page. Drafts are only visible to staff.</p>
      {!posts && <Skeleton className="h-40" />}
      {posts && posts.length === 0 && <p className="text-ink-soft">No posts yet.</p>}
      <ul className="space-y-3">
        {(posts ?? []).map((p) => {
          return (
            <li key={p.id} className="panel p-3 sm:p-4 grid grid-cols-[4rem_minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 sm:gap-4">
              <div className="size-16 rounded-2xl overflow-hidden bg-mist shrink-0"><Poster event={{ poster: p.cover, title: p.title, shortTitle: '' }} sizes="64px" /></div>
              <div className="min-w-0">
                <p className="font-bold line-clamp-2 break-any">{p.title}</p>
                <p className="text-sm text-ink-soft num">{p.publishedAt ? newsDate(p.publishedAt) : 'Not published yet'}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {p.status === 'published' ? <StatusPill tone="done">Published</StatusPill> : <StatusPill tone="muted">Draft</StatusPill>}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-1 -mb-1 sm:mb-0">
                {p.status !== 'published' && <span className="icon-gap" aria-hidden />}
                {p.status === 'published' && <Link to={`/news/${p.id}`} className="icon-btn icon-btn-ghost" aria-label={`View ${p.title} on the site`} title="View on the site"><Eye aria-hidden /></Link>}
                <Link to={p.id} className="icon-btn icon-btn-ghost" aria-label={`Edit ${p.title}`} title="Edit"><Pencil aria-hidden /></Link>
                <button type="button" className="icon-btn icon-btn-danger" aria-label={`Delete ${p.title}`} title="Delete" onClick={async () => {
                  if (!db || !(await confirmAction({ title: 'Delete this post?', message: 'It is removed from the site for good.', confirmLabel: 'Delete post', tone: 'danger' }))) return;
                  try { await deleteDoc(doc(db, 'news', p.id)); await logActivity('Deleted news', p.title, p.id); toast('Post deleted.'); } catch { toast('The post could not be deleted.', 'error'); }
                }}><Trash2 aria-hidden /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
