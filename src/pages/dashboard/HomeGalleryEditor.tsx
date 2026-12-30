import { useMemo, useState } from 'react';
import { posterImg, useGallery } from '../../lib/data';
import { HOME_GALLERY_SIZE, latestUploads, pickHomeGallery, saveHomeGallery, useHomeGallery, type HomeGallery } from '../../lib/homeGallery';
import { logActivity } from '../../lib/activity';
import { ArrowLeft, ArrowRight, Images, Trash2 } from 'lucide-react';
import { Dialog, Spinner, toast } from '../../components/ui';

function move<T>(list: T[], i: number, by: number): T[] {
  const next = [...list];
  const j = i + by;
  if (j < 0 || j >= next.length) return list;
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Site content: which four photos the Gallery section on Home shows (the latest uploads, or ones chosen here). */
export function HomeGalleryEditor() {
  const saved = useHomeGallery();
  const gallery = useGallery();
  const [draft, setDraft] = useState<HomeGallery | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const d = draft ?? saved;
  const dirty = draft !== null && (draft.mode !== saved.mode || (draft.mode === 'chosen' && draft.ids.join() !== saved.ids.join()));
  const photos = useMemo(() => latestUploads(gallery ?? []), [gallery]);
  const shown = useMemo(() => pickHomeGallery(gallery ?? [], d), [gallery, d]);

  const toggle = (id: string) => {
    const ids = d.ids.includes(id) ? d.ids.filter((x) => x !== id) : [...d.ids, id];
    if (ids.length > HOME_GALLERY_SIZE) { toast(`The home gallery shows ${HOME_GALLERY_SIZE} photos. Remove one first.`, 'error'); return; }
    setDraft({ mode: 'chosen', ids });
  };

  async function save() {
    setBusy(true);
    try {
      await saveHomeGallery(d);
      await logActivity('Changed the home gallery', 'Site content', d.mode === 'chosen' ? `${d.ids.length} chosen photos` : 'latest uploads');
      setDraft(null);
      toast('Saved. The home page shows these photos straight away.');
    } catch {
      toast('The home gallery could not be saved. If this keeps happening, the database rules may need publishing.', 'error');
    } finally { setBusy(false); }
  }

  return (
    <section className="panel p-6 space-y-5" aria-labelledby="sc-home-gallery">
      <div className="flex items-center justify-between gap-3">
        <h3 id="sc-home-gallery" className="t-card">Home gallery</h3>
        {d.mode === 'chosen' && <span className="pill bg-ink text-lime num shrink-0">{d.ids.length} of {HOME_GALLERY_SIZE}</span>}
      </div>
      <p className="text-sm text-ink-soft">
        The four photos in the Gallery section on the home page. Show the latest uploads from Dashboard → Gallery, or choose
        the photos yourself. Saved on its own with the button in this box.
      </p>
      <div role="radiogroup" aria-label="Home gallery photos" className="even-cols">
        <button type="button" role="radio" aria-checked={d.mode === 'recent'} className="btn btn-chip" onClick={() => setDraft({ mode: 'recent', ids: d.ids })}>Latest uploads</button>
        <button type="button" role="radio" aria-checked={d.mode === 'chosen'} className="btn btn-chip" onClick={() => setDraft({ mode: 'chosen', ids: d.ids })}>Choose photos</button>
      </div>

      <div>
        <p className="font-semibold">On the home page{dirty ? ' after saving' : ''}</p>
        {d.mode === 'chosen' && (
          <p className="mt-1 text-sm text-ink-soft">
            The photos show in number order. Use the arrows under a chosen photo to move it, and the bin to take it out. Places
            you have not chosen show the latest uploads.
          </p>
        )}
        <ol className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Photos on the home page">
          {shown.map((g, i) => {
            const img = posterImg(g.src);
            const chosen = d.mode === 'chosen' && i < d.ids.length && d.ids[i] === g.id;
            return (
              <li key={g.id} className="min-w-0" data-home-photo={chosen ? 'chosen' : 'latest'}>
                <div className="frame aspect-square relative">
                  {img && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 640px) 25vw, 50vw" alt={g.alt} className="w-full h-full object-cover" loading="lazy" decoding="async" />}
                  <span className="absolute top-1.5 left-1.5 min-w-[26px] h-[26px] px-1 rounded-full bg-ink text-lime text-sm font-bold grid place-items-center num" aria-hidden>{i + 1}</span>
                  {d.mode === 'chosen' && !chosen && <span className="absolute bottom-1.5 left-1.5 pill bg-ink/80 text-white">Latest upload</span>}
                </div>
                {chosen && (
                  <div className="mt-1 flex justify-center">
                    <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move photo ${i + 1} earlier`} disabled={i === 0} onClick={() => setDraft({ mode: 'chosen', ids: move(d.ids, i, -1) })}><ArrowLeft aria-hidden /></button>
                    <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move photo ${i + 1} later`} disabled={i === d.ids.length - 1} onClick={() => setDraft({ mode: 'chosen', ids: move(d.ids, i, 1) })}><ArrowRight aria-hidden /></button>
                    <button type="button" className="icon-btn icon-btn-danger" aria-label={`Take out photo ${i + 1}`} onClick={() => setDraft({ mode: 'chosen', ids: d.ids.filter((x) => x !== g.id) })}><Trash2 aria-hidden /></button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {d.mode === 'chosen' && (
        <button type="button" className="btn btn-outline btn-block" onClick={() => setPicking(true)}><Images className="size-5" aria-hidden /> Choose from gallery</button>
      )}

      <Dialog open={picking} onClose={() => setPicking(false)} title="Choose from the gallery" fill
        footer={<button type="button" className="btn btn-primary btn-block" onClick={() => setPicking(false)}>Done</button>}>
        <p className="text-sm text-ink-soft">Tap up to {HOME_GALLERY_SIZE} photos for the home gallery, or tap one again to take it out. Newest uploads first. <span className="num font-semibold">{d.ids.length} of {HOME_GALLERY_SIZE}</span> chosen.</p>
        <ul className="mt-3 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2" aria-label="Gallery photos to choose from">
          {photos.map((g) => {
            const img = posterImg(g.src);
            const at = d.ids.indexOf(g.id);
            const on = at >= 0;
            return (
              <li key={g.id}>
                <button type="button" aria-pressed={on} onClick={() => toggle(g.id)} className={`tap-card frame aspect-square relative block w-full ring-4 ${on ? 'ring-leaf' : 'ring-transparent'}`} aria-label={`${on ? 'Remove from' : 'Add to'} home gallery: ${g.alt}`}>
                  {img && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1024px) 180px, 33vw" alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />}
                  {on && <span className="absolute top-1 right-1 pill bg-leaf text-white num">{at + 1}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </Dialog>

      {dirty && (
        <div className="even-row [--even-min:12rem]">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy && <Spinner label="Saving" />} Save home gallery</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDraft(null)}>Undo changes</button>
        </div>
      )}
    </section>
  );
}
