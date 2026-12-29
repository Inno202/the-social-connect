import { useEffect, useState, type FormEvent } from 'react';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { StatusPill } from '../../components/StatusPill';
import { Poster } from '../../components/Poster';
import { auth, db } from '../../lib/firebase';
import { useEvents, posterImg } from '../../lib/data';
import { newsDate, newsSlug, newestFirst, toNews, type NewsPost } from '../../lib/news';
import { cloudinaryReady, uploadsReady, isSafeImageUrl, uploadImage, checkImage, place } from '../../lib/cloudinary';
import { useMediaVersion } from '../../lib/media';
import { CharCount, Dialog, Skeleton, Spinner, confirmAction, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import { reportError } from '../../lib/errorLog';

const EMPTY: NewsPost = { id: '', title: '', summary: '', body: '', cover: '', coverAlt: '', eventId: '', status: 'draft', publishedAt: null };

/** Write or edit one post. "Save draft" keeps it hidden; "Publish" puts it on the News page (and "Unpublish" takes it off). */
function NewsDialog({ post, onClose }: { post: NewsPost | null; onClose: () => void }) {
  const { events } = useEvents({ includeDrafts: true });
  const [p, setP] = useState<NewsPost>(EMPTY);
  const [busy, setBusy] = useState<'' | 'draft' | 'publish' | 'upload'>('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  useMediaVersion();
  useEffect(() => { setP(post ?? EMPTY); setErrors({}); }, [post]);
  // Closing with unsaved writing asks first (the close button, a tap outside, Escape or the back button).
  const changed = !!post && JSON.stringify(p) !== JSON.stringify(post);
  const close = async () => {
    if (changed && !(await confirmAction({ title: 'Discard your changes?', message: 'What you wrote in this post is not saved yet.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', tone: 'danger' }))) return;
    onClose();
  };
  const set = (x: Partial<NewsPost>) => setP((v) => ({ ...v, ...x }));
  const live = p.status === 'published' && !!p.id;
  const err = (k: string) => ({ 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `${k}-err` : undefined });

  async function save(e: FormEvent) {
    e.preventDefault();
    const publish = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'publish';
    const x: Record<string, string> = {};
    if (p.title.trim().length < 3) x['n-title'] = 'Give the post a title.';
    if (p.cover && !isSafeImageUrl(p.cover)) x['n-cover'] = 'Upload a photo, or use a Cloudinary https link.';
    if (publish && p.body.trim().length < 20 && p.summary.trim().length < 20) x['n-body'] = 'Write the post before publishing it.';
    setErrors(x);
    const first = Object.keys(x)[0];
    if (first) { document.getElementById(first)?.focus(); return; }
    if (!db || !auth?.currentUser) return;
    setBusy(publish ? 'publish' : 'draft');
    const id = p.id || newsSlug(p.title);
    const status = publish ? 'published' : 'draft';
    try {
      await setDoc(doc(db, 'news', id), {
        title: p.title.trim(),
        summary: p.summary.trim(),
        body: p.body.trim(),
        cover: p.cover,
        coverAlt: p.coverAlt.trim(),
        eventId: p.eventId,
        status,
        // Keeps the first publish date when a live post is saved again.
        publishedAt: publish ? (p.publishedAt ? Timestamp.fromMillis(p.publishedAt) : serverTimestamp()) : (p.publishedAt ? Timestamp.fromMillis(p.publishedAt) : null),
        createdAt: post?.id ? (post as NewsPost & { createdAt?: Timestamp }).createdAt ?? serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: auth.currentUser.uid,
      });
      await logActivity(publish ? 'Published news' : live ? 'Unpublished news' : 'Saved news draft', p.title.trim(), id);
      toast(publish ? 'Published on the News page.' : 'Saved as a draft. Only staff can see it.');
      onClose();
    } catch (er) {
      reportError('form', er, 'news');
      toast('The post could not be saved. Check that the database rules are published.', 'error');
    } finally {
      setBusy('');
    }
  }

  const img = p.cover ? posterImg(p.cover) : null;
  return (
    <Dialog
      open={!!post}
      onClose={() => void close()}
      title={p.id ? 'Edit news post' : 'New news post'}
      footer={
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button type="button" className="btn btn-outline col-span-2 sm:col-span-1" onClick={() => void close()}>Cancel</button>
          <button type="submit" form="news-form" name="action" value="draft" className="btn btn-outline" disabled={!!busy}>{busy === 'draft' && <Spinner label="Saving" />} {live ? 'Unpublish' : 'Save draft'}</button>
          <button type="submit" form="news-form" name="action" value="publish" className="btn btn-primary" disabled={!!busy}>{busy === 'publish' && <Spinner label="Publishing" />} {live ? 'Save' : 'Publish'}</button>
        </div>
      }
    >
      <form id="news-form" noValidate onSubmit={save} className="grid gap-5">
        <div className="min-w-0">
          <label htmlFor="n-title" className="field-label">Title</label>
          <input id="n-title" className="field" maxLength={120} value={p.title} onChange={(e) => set({ title: e.target.value })} {...err('n-title')} />
          {errors['n-title'] && <p id="n-title-err" className="field-error">{errors['n-title']}</p>}
        </div>
        <div className="min-w-0">
          <label htmlFor="n-summary" className="field-label">Summary (shown on the card)</label>
          <textarea id="n-summary" rows={2} className="field" maxLength={300} value={p.summary} onChange={(e) => set({ summary: e.target.value })} />
          <CharCount value={p.summary} max={300} />
        </div>
        <div className="min-w-0">
          <label htmlFor="n-body" className="field-label">Post</label>
          <textarea id="n-body" rows={8} className="field" maxLength={8000} value={p.body} onChange={(e) => set({ body: e.target.value })} aria-describedby={errors['n-body'] ? 'n-body-err' : 'n-body-help'} aria-invalid={!!errors['n-body']} />
          {errors['n-body'] ? <p id="n-body-err" className="field-error">{errors['n-body']}</p> : <p id="n-body-help" className="field-help">Leave an empty line between paragraphs. Text only.</p>}
        </div>
        <div className="space-y-3 min-w-0">
          <p className="field-label">Photo</p>
          <div className="flex flex-wrap items-center gap-3">
            {img && <img src={img.src} alt="" className="h-20 w-32 object-cover rounded-xl bg-mist" />}
            <label className="btn btn-outline" aria-disabled={!uploadsReady}>
              {busy === 'upload' && <Spinner label="Uploading" />} {p.cover ? 'Change photo' : 'Upload photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!uploadsReady || !!busy} onChange={async (ev) => {
                const f = ev.target.files?.[0]; if (!f) return;
                const bad = checkImage(f); if (bad) { toast(bad, 'error'); return; }
                setBusy('upload');
                try { set({ cover: await uploadImage(f, place.news()) }); } catch (er) { reportError('upload', er, 'news'); toast((er as Error).message, 'error'); } finally { setBusy(''); }
              }} />
            </label>
            {p.cover && <button type="button" className="btn btn-ghost" onClick={() => set({ cover: '', coverAlt: '' })}>Remove photo</button>}
          </div>
          {!cloudinaryReady && <p className="field-help">Photos are shrunk to 1600 px and kept in the site's database.</p>}
          {errors['n-cover'] && <p id="n-cover-err" className="field-error">{errors['n-cover']}</p>}
          {p.cover && (
            <div className="min-w-0">
              <label htmlFor="n-alt" className="field-label">What is in the photo (optional)</label>
              <input id="n-alt" className="field" maxLength={150} value={p.coverAlt} onChange={(e) => set({ coverAlt: e.target.value })} aria-describedby="n-alt-help" />
              <p id="n-alt-help" className="field-help">Read aloud to blind visitors. Leave empty to use the post's title.</p>
            </div>
          )}
        </div>
        <div className="min-w-0">
          <label htmlFor="n-event" className="field-label">Link to an event (optional)</label>
          <select id="n-event" className="field" value={p.eventId} onChange={(e) => set({ eventId: e.target.value })}>
            <option value="">No event</option>
            {(events ?? []).map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
          </select>
        </div>
      </form>
    </Dialog>
  );
}

export default function NewsAdmin() {
  const [posts, setPosts] = useState<(NewsPost & { createdAt?: Timestamp })[] | null>(null);
  const [editing, setEditing] = useState<NewsPost | null>(null);
  useMediaVersion();
  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, 'news'), (s) => setPosts(s.docs.map((d) => ({ ...toNews(d.id, d.data({ serverTimestamps: 'estimate' })), createdAt: d.data().createdAt })).sort((a, b) => (a.status === b.status ? newestFirst(a, b) : a.status === 'draft' ? -1 : 1))), () => setPosts([]));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="t-section">News</h2>
        <button type="button" className="btn btn-primary shrink-0" onClick={() => setEditing({ ...EMPTY })}><Plus className="size-5" aria-hidden /> New post</button>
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
                <button type="button" className="icon-btn icon-btn-ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.title}`} title="Edit"><Pencil aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-danger" aria-label={`Delete ${p.title}`} title="Delete" onClick={async () => {
                  if (!db || !(await confirmAction({ title: 'Delete this post?', message: 'It is removed from the site for good.', confirmLabel: 'Delete post', tone: 'danger' }))) return;
                  try { await deleteDoc(doc(db, 'news', p.id)); await logActivity('Deleted news', p.title, p.id); toast('Post deleted.'); } catch { toast('The post could not be deleted.', 'error'); }
                }}><Trash2 aria-hidden /></button>
              </div>
            </li>
          );
        })}
      </ul>
      <NewsDialog post={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
