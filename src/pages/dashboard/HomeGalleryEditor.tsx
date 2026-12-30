import { useMemo, useState } from 'react';
import { posterImg, useGallery } from '../../lib/data';
import { HOME_GALLERY_SIZE, latestUploads, pickHomeGallery, saveHomeGallery, useHomeGallery, type HomeGallery } from '../../lib/homeGallery';
import { logActivity } from '../../lib/activity';
import { Spinner, toast } from '../../components/ui';

/** Site content: which four photos the Gallery section on Home shows (the latest uploads, or ones chosen here). */
export function HomeGalleryEditor() {
  const saved = useHomeGallery();
  const gallery = useGallery();
  const [draft, setDraft] = useState<HomeGallery | null>(null);
  const [busy, setBusy] = useState(false);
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
        <ul className="mt-2 grid grid-cols-4 gap-2" aria-label="Photos on the home page">
          {shown.map((g, i) => {
            const img = posterImg(g.src);
            return (
              <li key={g.id} className="frame aspect-square relative">
                {img && <img src={img.src} srcSet={img.srcSet} sizes="160px" alt={g.alt} className="w-full h-full object-cover" loading="lazy" decoding="async" />}
                <span className="absolute top-1 left-1 min-w-[26px] h-[26px] px-1 rounded-full bg-ink text-lime text-sm font-bold grid place-items-center num" aria-hidden>{i + 1}</span>
              </li>
            );
          })}
        </ul>
        {d.mode === 'chosen' && d.ids.length < HOME_GALLERY_SIZE && (
          <p className="mt-2 text-sm text-ink-soft">Places you have not chosen are filled with the latest uploads.</p>
        )}
      </div>

      {d.mode === 'chosen' && (
        <div>
          <p className="font-semibold">Tap up to {HOME_GALLERY_SIZE} photos, newest first</p>
          <ul className="mt-2 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 max-h-[28rem] overflow-y-auto p-1" aria-label="Gallery photos to choose from">
            {photos.map((g) => {
              const img = posterImg(g.src);
              const at = d.ids.indexOf(g.id);
              const on = at >= 0;
              return (
                <li key={g.id}>
                  <button type="button" aria-pressed={on} onClick={() => toggle(g.id)} className={`tap-card frame aspect-square relative block w-full ring-4 ${on ? 'ring-leaf' : 'ring-transparent'}`} aria-label={`${on ? 'Remove from' : 'Add to'} home gallery: ${g.alt}`}>
                    {img && <img src={img.src} srcSet={img.srcSet} sizes="120px" alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />}
                    {on && <span className="absolute top-1 right-1 pill bg-leaf text-white num">{at + 1}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {dirty && (
        <div className="even-row [--even-min:12rem]">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy && <Spinner label="Saving" />} Save home gallery</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDraft(null)}>Undo changes</button>
        </div>
      )}
    </section>
  );
}
