import { useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useGallery, posterImg } from '../../lib/data';
import { uploadsReady, uploadImage, checkImage, place } from '../../lib/cloudinary';
import { saYear } from '../../lib/content';
import { bySeason, defaultAlt, reorder, seasonOptions, GENERAL_ALBUM } from '../../lib/gallery';
import type { GalleryItem } from '../../lib/types';
import { Spinner, confirmAction, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import { useMediaVersion } from '../../lib/media';

const MAX_AT_ONCE = 30;
const problem = (err: unknown) => ((err as { code?: string }).code === 'permission-denied' ? 'The database refused it. Ask an admin to check your role.' : (err as Error).message || 'Try again.');

/** Season choices: next year back to 2015, then "not known" (0). */
function SeasonSelect({ value, onChange, id, label }: { value: number; onChange: (y: number) => void; id?: string; label?: string }) {
  const years = seasonOptions();
  return (
    <select id={id} aria-label={label} className="field num" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {!years.includes(value) && value > 0 && <option value={value}>{value}</option>}
      {years.map((y) => <option key={y} value={y}>{y}</option>)}
      <option value={0}>Not known</option>
    </select>
  );
}

/** One photo: its description, event and season are saved as soon as you leave the field. */
function PhotoCard({ g, index, total, where, onMove }: { g: GalleryItem; index: number; total: number; where: string; onMove: (step: -1 | 1) => void }) {
  const img = posterImg(g.src);
  const save = async (patch: Partial<Pick<GalleryItem, 'alt' | 'group' | 'year'>>) => {
    if (!db) return;
    const group = patch.group ?? g.group;
    const year = patch.year ?? g.year;
    // A description that was only the automatic one follows the photo to its new event or season.
    const alt = patch.alt ?? (g.alt === defaultAlt(g.group || GENERAL_ALBUM, g.year) ? defaultAlt(group, year) : g.alt);
    try { await updateDoc(doc(db, 'gallery', g.id), { ...patch, alt }); toast('Saved.'); }
    catch (err) { toast(`Not saved. ${problem(err)}`, 'error'); }
  };
  const remove = async () => {
    if (!db || !(await confirmAction({ title: 'Delete this photo?', message: 'It is removed from the gallery and the home page.', confirmLabel: 'Delete photo', tone: 'danger' }))) return;
    try { await deleteDoc(doc(db, 'gallery', g.id)); await logActivity('Removed gallery photo', g.group, g.alt); toast('Photo deleted.'); }
    catch (err) { toast(`The photo could not be deleted. ${problem(err)}`, 'error'); }
  };
  return (
    <li className="panel p-3 min-w-0">
      <fieldset className="min-w-0">
        <legend className="sr-only">Photo {index + 1} of {total} in {where}</legend>
        <div className="frame aspect-[4/3] !rounded-2xl">
          {img && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1280px) 22vw, (min-width: 640px) 40vw, 90vw" width={img.width} height={img.height} alt={g.alt} className="w-full h-full object-cover" loading="lazy" decoding="async" />}
        </div>
        <div className="grid gap-2 p-1 pt-3">
          <textarea key={`alt-${g.alt}`} rows={2} className="field resize-none" aria-label="What is in the photo (optional)" placeholder="What is in the photo (optional)" defaultValue={g.alt} maxLength={200}
            onBlur={(e) => { const v = e.target.value.replace(/\s+/g, ' ').trim() || defaultAlt(g.group || GENERAL_ALBUM, g.year); if (v !== g.alt) void save({ alt: v }); else e.target.value = g.alt; }} />
          <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
            <input key={`group-${g.group}`} className="field" aria-label="Event" list="gallery-events" defaultValue={g.group} maxLength={60}
              onBlur={(e) => { const v = e.target.value.trim() || GENERAL_ALBUM; if (v !== g.group) void save({ group: v }); else e.target.value = g.group; }} />
            <SeasonSelect label="Season" value={g.year} onChange={(year) => void save({ year })} />
          </div>
          <div className="flex items-center justify-between">
            <span className="flex">
              <button type="button" className="icon-btn icon-btn-ghost" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move earlier"><ArrowLeft aria-hidden /></button>
              <button type="button" className="icon-btn icon-btn-ghost" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Move later"><ArrowRight aria-hidden /></button>
            </span>
            <button type="button" className="icon-btn icon-btn-danger" onClick={remove} aria-label="Delete photo"><Trash2 aria-hidden /></button>
          </div>
        </div>
      </fieldset>
    </li>
  );
}

export default function GalleryAdmin() {
  useMediaVersion(); // re-render when a photo stored in the database arrives
  const items = useGallery();
  const seasons = useMemo(() => bySeason(items ?? []), [items]);
  const albums = useMemo(() => [...new Set((items ?? []).map((g) => g.group.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [items]);
  const [season, setSeason] = useState(saYear);
  const [album, setAlbum] = useState('');
  const [progress, setProgress] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function addPhotos(files: File[]) {
    if (!db || !files.length) return;
    if (files.length > MAX_AT_ONCE) toast(`Adding the first ${MAX_AT_ONCE}. Add the rest in a second go.`);
    const list = files.slice(0, MAX_AT_ONCE);
    const name = album.trim().slice(0, 60) || GENERAL_ALBUM;
    let order = Math.max(0, ...(items ?? []).map((g) => g.order)) + 1;
    let added = 0;
    for (let i = 0; i < list.length; i++) {
      setProgress(list.length > 1 ? `${i + 1} of ${list.length}` : '');
      const bad = checkImage(list[i]);
      if (bad) { toast(`${list[i].name}: ${bad}`, 'error'); continue; }
      try {
        const src = await uploadImage(list[i], place.gallery(name, season));
        await addDoc(collection(db, 'gallery'), { src, alt: defaultAlt(name, season), group: name, year: season, order: order++ });
        added++;
      } catch (err) { toast(`${list[i].name}: ${problem(err)}`, 'error'); }
    }
    setProgress(null);
    if (input.current) input.current.value = '';
    if (!added) return;
    const where = `${name}${season ? ` ${season}` : ''}`;
    toast(`Added ${added} photo${added === 1 ? '' : 's'} to ${where}. You can add what is in each photo below (optional).`);
    await logActivity('Added gallery photos', where, `${added} photo${added === 1 ? '' : 's'}`);
  }

  async function move(list: GalleryItem[], index: number, step: -1 | 1) {
    if (!db) return;
    const changes = reorder(list, index, step);
    if (!changes.length) return;
    const batch = writeBatch(db);
    for (const c of changes) batch.update(doc(db, 'gallery', c.id), { order: c.order });
    try { await batch.commit(); } catch (err) { toast(`Not moved. ${problem(err)}`, 'error'); }
  }

  return (
    <div className="space-y-6">
      <h2 className="t-section">Gallery</h2>
      <div className="panel p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[11rem_minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <label htmlFor="up-season" className="field-label">Season</label>
          <SeasonSelect id="up-season" value={season} onChange={setSeason} />
        </div>
        <div className="min-w-0">
          <label htmlFor="up-event" className="field-label">Event</label>
          <input id="up-event" className="field" list="gallery-events" value={album} maxLength={60} placeholder="For example: Spring Blow" onChange={(e) => setAlbum(e.target.value)} />
          <datalist id="gallery-events">{albums.map((a) => <option key={a} value={a} />)}</datalist>
        </div>
        <div className="sm:col-span-2 lg:col-span-1">
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Photos to add"
            disabled={!uploadsReady || progress !== null} onChange={(e) => void addPhotos(Array.from(e.target.files ?? []))} />
          <button type="button" className="btn btn-primary btn-block lg:w-auto" disabled={!uploadsReady || progress !== null} onClick={() => input.current?.click()}>
            {progress !== null ? <><Spinner label="Adding photos" /> <span className="num">Adding{progress ? ` ${progress}` : ''}</span></> : 'Add photos'}
          </button>
        </div>
      </div>
      <p className="text-sm text-ink-soft prose-w">
        New photos are filed under the season and event above (with no event, they go under “{GENERAL_ALBUM}”). The gallery page shows them by
        season, newest first, then by event. You can choose several photos at once, up to <span className="num">{MAX_AT_ONCE}</span>; they are made
        smaller before upload. Give each one a short description below.
      </p>

      {!items && <div className="h-48 rounded-[var(--radius-xl)] bg-mist animate-pulse" />}
      {items && items.length === 0 && <p className="panel p-6 text-ink-soft">No photos yet. Choose a season and event above, then add photos.</p>}
      <div className="space-y-12">
        {seasons.map((s) => (
          <section key={s.year} aria-labelledby={`season-${s.year}`} className="space-y-6">
            <h3 id={`season-${s.year}`} className="t-card">
              {s.year ? <><span className="num">{s.year}</span> season</> : 'Season not known'} <span className="text-ink-soft num">({s.count})</span>
            </h3>
            {s.albums.map((a) => {
              const where = `${a.name}${s.year ? ` ${s.year}` : ''}`;
              return (
                <div key={a.name} className="space-y-3">
                  <p className="eyebrow text-ink-soft">{a.name} <span className="num">({a.photos.length})</span></p>
                  <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {a.photos.map((g, i) => <PhotoCard key={g.id} g={g} index={i} total={a.photos.length} where={where} onMove={(step) => void move(a.photos, i, step)} />)}
                  </ul>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
