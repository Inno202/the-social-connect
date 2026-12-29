import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { ArrowLeft } from 'lucide-react';
import { auth, db } from '../../lib/firebase';
import { useEvents, posterImg } from '../../lib/data';
import { newsSlug, toNews, type NewsPost } from '../../lib/news';
import { cloudinaryReady, uploadsReady, isSafeImageUrl, uploadImage, checkImage, place } from '../../lib/cloudinary';
import { useMediaVersion } from '../../lib/media';
import { useUnsavedGuard } from '../../lib/useUnsavedGuard';
import { CharCount, Skeleton, Spinner, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import { reportError } from '../../lib/errorLog';

const EMPTY: NewsPost = { id: '', title: '', summary: '', body: '', cover: '', coverAlt: '', eventId: '', status: 'draft', publishedAt: null };
type Loaded = NewsPost & { createdAt?: Timestamp };

/** Write or edit one post on its own page, like the event editor. "Save draft" keeps it hidden; "Publish" puts it
 *  on the News page (and "Unpublish" takes it off). Leaving with unsaved writing asks first. */
export default function NewsEditor() {
  useMediaVersion();
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const { events } = useEvents({ includeDrafts: true });
  const [post, setPost] = useState<Loaded | null>(isNew ? { ...EMPTY } : null);
  const [p, setP] = useState<NewsPost>(EMPTY);
  const [busy, setBusy] = useState<'' | 'draft' | 'publish' | 'upload'>('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isNew) { setPost({ ...EMPTY }); setP({ ...EMPTY }); return; }
    if (!db || !id) return;
    void getDoc(doc(db, 'news', id)).then((d) => {
      const x: Loaded = d.exists() ? { ...toNews(d.id, d.data()), createdAt: d.data().createdAt } : { ...EMPTY };
      setPost(x);
      const { createdAt: _c, ...rest } = x;
      setP(rest);
    }).catch(() => { setPost({ ...EMPTY }); setP({ ...EMPTY }); });
  }, [id, isNew]);

  const base = post ? (({ createdAt: _c, ...rest }) => rest)(post) : null;
  useUnsavedGuard(!saved && !!base && JSON.stringify(p) !== JSON.stringify(base));

  if (!post) return <Skeleton className="h-96" />;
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
    if (!db || !auth?.currentUser || !post) return;
    setBusy(publish ? 'publish' : 'draft');
    const pid = p.id || newsSlug(p.title);
    try {
      await setDoc(doc(db, 'news', pid), {
        title: p.title.trim(),
        summary: p.summary.trim(),
        body: p.body.trim(),
        cover: p.cover,
        coverAlt: p.coverAlt.trim(),
        eventId: p.eventId,
        status: publish ? 'published' : 'draft',
        // Keeps the first publish date when a live post is saved again.
        publishedAt: p.publishedAt ? Timestamp.fromMillis(p.publishedAt) : publish ? serverTimestamp() : null,
        createdAt: post.id ? post.createdAt ?? serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: auth.currentUser.uid,
      });
      await logActivity(publish ? 'Published news' : live ? 'Unpublished news' : 'Saved news draft', p.title.trim(), pid);
      setSaved(true);
      toast(publish ? 'Published on the News page.' : 'Saved as a draft. Only staff can see it.');
      nav('/dashboard/news');
    } catch (er) {
      reportError('form', er, 'news');
      toast('The post could not be saved. Check that the database rules are published.', 'error');
    } finally {
      setBusy('');
    }
  }

  const img = p.cover ? posterImg(p.cover) : null;
  return (
    <form onSubmit={save} noValidate className="space-y-6">
      <Link to="/dashboard/news" className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-ink-soft hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> All posts</Link>
      <h2 className="t-section">{isNew ? 'New post' : 'Edit post'}</h2>

      <section className="panel p-6 grid gap-5" aria-label="Writing">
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
          <textarea id="n-body" rows={10} className="field" maxLength={8000} value={p.body} onChange={(e) => set({ body: e.target.value })} aria-describedby={errors['n-body'] ? 'n-body-err' : 'n-body-help'} aria-invalid={!!errors['n-body']} />
          {errors['n-body'] ? <p id="n-body-err" className="field-error">{errors['n-body']}</p> : <p id="n-body-help" className="field-help">Leave an empty line between paragraphs. Text only.</p>}
        </div>
      </section>

      <section className="panel p-6 space-y-4" aria-labelledby="n-photo-h">
        <h3 id="n-photo-h" className="t-card">Photo</h3>
        <div className="flex flex-wrap items-center gap-3">
          {img && <img src={img.src} alt="" width={128} height={80} className="h-20 w-32 object-cover rounded-xl bg-mist" />}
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
      </section>

      <section className="panel p-6 grid gap-5" aria-label="Event">
        <div className="min-w-0">
          <label htmlFor="n-event" className="field-label">Link to an event (optional)</label>
          <select id="n-event" className="field" value={p.eventId} onChange={(e) => set({ eventId: e.target.value })}>
            <option value="">No event</option>
            {(events ?? []).map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
          </select>
        </div>
      </section>

      <div className="even-row [--even-min:10rem]">
        <button type="submit" name="action" value="publish" className="btn btn-primary btn-lg" disabled={!!busy}>{busy === 'publish' && <Spinner label="Publishing" />} {live ? 'Save' : 'Publish'}</button>
        <button type="submit" name="action" value="draft" className="btn btn-outline btn-lg" disabled={!!busy}>{busy === 'draft' && <Spinner label="Saving" />} {live ? 'Unpublish' : 'Save draft'}</button>
        <Link to="/dashboard/news" className="btn btn-ghost btn-lg">Cancel</Link>
      </div>
    </form>
  );
}
