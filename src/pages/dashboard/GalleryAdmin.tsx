import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { Check, CheckSquare, GripVertical, Trash2, X } from 'lucide-react';
import {
  DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type Announcements, type DragEndEvent, type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { db } from '../../lib/firebase';
import { useEvents, useGallery, posterImg } from '../../lib/data';
import { uploadsReady, uploadImage, checkImage, place } from '../../lib/cloudinary';
import { saYear } from '../../lib/content';
import { albumChoices, bySeason, defaultAlt, moveTo, seasonOptions, GENERAL_ALBUM } from '../../lib/gallery';
import type { GalleryItem } from '../../lib/types';
import { Spinner, confirmAction, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import { useMediaVersion } from '../../lib/media';

const MAX_AT_ONCE = 30;
const problem = (err: unknown) => ((err as { code?: string }).code === 'permission-denied' ? 'The database refused it. Ask an admin to check your role.' : (err as Error).message || 'Try again.');

/** Season choices: next year back to 2015, then "not known" (0). */
function SeasonSelect({ value, onChange, id, label, compact }: { value: number; onChange: (y: number) => void; id?: string; label?: string; compact?: boolean }) {
  const years = seasonOptions();
  return (
    <select id={id} aria-label={label} className={`field num ${compact ? '!pl-3 !pr-1' : ''}`} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {!years.includes(value) && value > 0 && <option value={value}>{value}</option>}
      {years.map((y) => <option key={y} value={y}>{y}</option>)}
      <option value={0}>Not known</option>
    </select>
  );
}

const NEW_ALBUM = '__new__';
interface AlbumSource { events: readonly { title: string; startsAt: string }[]; albums: readonly string[] }

/** The event a photo is filed under: a real drop-down of MSB's events (the chosen season's first), the albums already
 *  in the gallery and the general set, or "New name…" to type one. */
function AlbumSelect({ id, label, value, season, source, onChange }: {
  id?: string; label?: string; value: string; season: number; source: AlbumSource; onChange: (name: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const choices = albumChoices(source.events, source.albums, season);
  const current = value.trim() || GENERAL_ALBUM;
  const listed = current === GENERAL_ALBUM || choices.season.includes(current) || choices.other.includes(current);
  const commit = (raw: string) => {
    const v = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
    setTyping(false);
    if (v && v !== current) onChange(v);
  };
  return (
    <div className="grid gap-2 min-w-0">
      <select id={id} aria-label={label} className={`field ${id ? '' : '!pl-3 !pr-1'}`} value={typing ? NEW_ALBUM : current}
        onChange={(e) => { const v = e.target.value; if (v === NEW_ALBUM) { setTyping(true); return; } setTyping(false); if (v !== current) onChange(v); }}>
        {!listed && <option value={current}>{current}</option>}
        {choices.season.length > 0 && (
          <optgroup label={season ? `${season} events` : 'Events'}>
            {choices.season.map((n) => <option key={n} value={n}>{n}</option>)}
          </optgroup>
        )}
        {choices.other.length > 0 && (
          <optgroup label="Other events">
            {choices.other.map((n) => <option key={n} value={n}>{n}</option>)}
          </optgroup>
        )}
        <option value={GENERAL_ALBUM}>{GENERAL_ALBUM} (general)</option>
        <option value={NEW_ALBUM}>New name…</option>
      </select>
      {typing && (
        <input className="field" autoFocus aria-label={`New ${label ? label.toLowerCase() : 'event'} name`} maxLength={60} placeholder="For example: Spring Blow"
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(e.currentTarget.value); } if (e.key === 'Escape') setTyping(false); }} />
      )}
    </div>
  );
}

/** One photo: drag it by the photo or the handle to change its place; its description, event and season are saved as
 *  soon as they change. */
interface Picking { on: boolean; has: (id: string) => boolean; toggle: (id: string) => void }

function PhotoCard({ g, index, total, where, source, picking }: { g: GalleryItem; index: number; total: number; where: string; source: AlbumSource; picking: Picking }) {
  const img = posterImg(g.src);
  const picked = picking.on && picking.has(g.id);
  // While choosing photos, a tap on a photo ticks it instead of starting a drag.
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: g.id, disabled: picking.on });
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 10 : undefined };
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
    <li ref={setNodeRef} style={style} className={`panel p-3 min-w-0 ${isDragging || picked ? 'shadow-xl ring-2 ring-leaf' : ''}`} data-photo={g.id}>
      <fieldset className="min-w-0">
        <legend className="sr-only">Photo {index + 1} of {total} in {where}</legend>
        <div className={`frame relative aspect-[4/3] !rounded-2xl select-none [-webkit-touch-callout:none] ${picking.on ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
          {...(picking.on ? { onClick: () => picking.toggle(g.id) } : listeners)} onContextMenu={(e) => e.preventDefault()}>
          {picking.on && (
            <label className="absolute top-2 left-2 z-[1] inline-flex size-11 items-center justify-center rounded-full bg-paper/90 shadow" onClick={(e) => e.stopPropagation()}>
              <input type="checkbox" className="peer sr-only" checked={picked} onChange={() => picking.toggle(g.id)} aria-label={`Select photo ${index + 1} of ${total} in ${where}`} />
              <span aria-hidden className={`inline-flex size-6 items-center justify-center rounded-md border-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${picked ? 'bg-leaf border-leaf text-white' : 'border-ink-soft bg-paper'}`}>
                {picked && <Check className="size-4" strokeWidth={3} />}
              </span>
            </label>
          )}
          {img && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1280px) 22vw, (min-width: 640px) 40vw, 90vw" width={img.width} height={img.height} alt={g.alt} className="w-full h-full object-cover pointer-events-none" loading="lazy" decoding="async" draggable={false} />}
        </div>
        <div className="grid gap-2 p-1 pt-3">
          <textarea key={`alt-${g.alt}`} rows={2} className="field resize-none" aria-label="What is in the photo (optional)" placeholder="What is in the photo (optional)" defaultValue={g.alt} maxLength={200}
            onBlur={(e) => { const v = e.target.value.replace(/\s+/g, ' ').trim() || defaultAlt(g.group || GENERAL_ALBUM, g.year); if (v !== g.alt) void save({ alt: v }); else e.target.value = g.alt; }} />
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 items-start">
            <AlbumSelect label="Event" value={g.group} season={g.year} source={source} onChange={(group) => void save({ group })} />
            <SeasonSelect compact label="Season" value={g.year} onChange={(year) => void save({ year })} />
          </div>
          <div className="flex items-center justify-between">
            <button type="button" ref={setActivatorNodeRef} className="icon-btn icon-btn-ghost cursor-grab active:cursor-grabbing touch-none"
              aria-label={`Drag to move photo ${index + 1} of ${total}`} disabled={picking.on} {...attributes} {...listeners}>
              <GripVertical aria-hidden />
            </button>
            <button type="button" className="icon-btn icon-btn-danger" onClick={remove} aria-label="Delete photo"><Trash2 aria-hidden /></button>
          </div>
        </div>
      </fieldset>
    </li>
  );
}

/** One event's photos in a season, sorted by dragging (mouse, touch after a short press, or keyboard on the handle:
 *  Space to pick up, arrows to move, Space to drop). */
function AlbumGrid({ photos, where, source, picking, onMove }: { photos: GalleryItem[]; where: string; source: AlbumSource; picking: Picking; onMove: (from: number, to: number) => void }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = photos.map((g) => g.id);
  const place = (id: UniqueIdentifier) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up photo ${place(active.id)} of ${ids.length} in ${where}.`,
    onDragOver: ({ over }) => (over ? `Photo is now at place ${place(over.id)} of ${ids.length}.` : 'Photo is outside the list.'),
    onDragEnd: ({ over }) => (over ? `Photo dropped at place ${place(over.id)} of ${ids.length}.` : 'Photo dropped. Its place did not change.'),
    onDragCancel: () => 'Moving cancelled. The photo kept its place.',
  };
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}
      accessibility={{ announcements, screenReaderInstructions: { draggable: 'To move a photo, press Space, use the arrow keys, then press Space again to drop it, or Escape to cancel.' } }}>
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {photos.map((g, i) => <PhotoCard key={g.id} g={g} index={i} total={photos.length} where={where} source={source} picking={picking} />)}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

export default function GalleryAdmin() {
  useMediaVersion(); // re-render when a photo stored in the database arrives
  const items = useGallery();
  const seasons = useMemo(() => bySeason(items ?? []), [items]);
  const albums = useMemo(() => [...new Set((items ?? []).map((g) => g.group.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [items]);
  const { events } = useEvents({ includeDrafts: true });
  const source = useMemo<AlbumSource>(() => ({ events: events ?? [], albums }), [events, albums]);
  const [season, setSeason] = useState(saYear);
  const [album, setAlbum] = useState('');
  const [progress, setProgress] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [deleting, setDeleting] = useState(false);
  // Photos deleted elsewhere drop out of the selection.
  const picked = useMemo(() => (items ?? []).filter((g) => chosen.has(g.id)), [items, chosen]);
  const toggle = (id: string) => setChosen((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const picking: Picking = { on: selecting, has: (id) => chosen.has(id), toggle };
  const stopSelecting = () => { setSelecting(false); setChosen(new Set()); };
  const setMany = (ids: string[], on: boolean) => setChosen((prev) => { const next = new Set(prev); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; });

  async function deleteChosen() {
    if (!db || !picked.length) return;
    const n = picked.length;
    const label = `${n} photo${n === 1 ? '' : 's'}`;
    if (!(await confirmAction({ title: `Delete ${label}?`, message: 'They are removed from the gallery and the home page. This cannot be undone.', confirmLabel: `Delete ${label}`, tone: 'danger' }))) return;
    setDeleting(true);
    try {
      for (let i = 0; i < picked.length; i += 400) {
        const batch = writeBatch(db);
        for (const g of picked.slice(i, i + 400)) batch.delete(doc(db, 'gallery', g.id));
        await batch.commit();
      }
      const events = [...new Set(picked.map((g) => `${g.group || GENERAL_ALBUM}${g.year ? ` ${g.year}` : ''}`))];
      await logActivity('Removed gallery photos', events.slice(0, 3).join(', ') + (events.length > 3 ? ` and ${events.length - 3} more` : ''), label);
      toast(`Deleted ${label}.`);
      stopSelecting();
    } catch (err) { toast(`The photos could not be deleted. ${problem(err)}`, 'error'); }
    finally { setDeleting(false); }
  }
  const input = useRef<HTMLInputElement>(null);

  async function addPhotos(files: File[]) {
    if (!db || !files.length) return;
    if (files.length > MAX_AT_ONCE) toast(`Adding the first ${MAX_AT_ONCE}. Add the rest in a second go.`);
    const list = files.slice(0, MAX_AT_ONCE);
    const name = album.trim().slice(0, 60) || GENERAL_ALBUM;
    // Newest uploads go to the top: numbered below every photo already there, in the order they were chosen.
    let order = Math.min(1, ...(items ?? []).map((g) => g.order)) - list.length;
    let added = 0;
    for (let i = 0; i < list.length; i++) {
      setProgress(list.length > 1 ? `${i + 1} of ${list.length}` : '');
      const bad = checkImage(list[i]);
      if (bad) { toast(`${list[i].name}: ${bad}`, 'error'); continue; }
      try {
        const src = await uploadImage(list[i], place.gallery(name, season));
        const photo = { src, alt: defaultAlt(name, season), group: name, year: season, order: order++ };
        // The upload time lets Home show the latest uploads. If the live database rules are older and refuse it,
        // the photo is saved without it rather than not at all.
        await addDoc(collection(db, 'gallery'), { ...photo, createdAt: serverTimestamp() })
          .catch((err: { code?: string }) => { if (err?.code === 'permission-denied') return addDoc(collection(db!, 'gallery'), photo); throw err; });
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

  async function move(list: GalleryItem[], from: number, to: number) {
    if (!db) return;
    const changes = moveTo(list, from, to);
    if (!changes.length) return;
    const batch = writeBatch(db);
    for (const c of changes) batch.update(doc(db, 'gallery', c.id), { order: c.order });
    try { await batch.commit(); } catch (err) { toast(`Not moved. ${problem(err)}`, 'error'); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="t-section">Gallery</h2>
        {!!items?.length && (selecting
          ? <button type="button" className="btn btn-outline" onClick={stopSelecting}><X aria-hidden /> Done</button>
          : <button type="button" className="btn btn-outline" onClick={() => setSelecting(true)}><CheckSquare aria-hidden /> Select photos</button>)}
      </div>
      <div className="panel p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[11rem_minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <label htmlFor="up-season" className="field-label">Season</label>
          <SeasonSelect id="up-season" value={season} onChange={setSeason} />
        </div>
        <div className="min-w-0">
          <label htmlFor="up-event" className="field-label">Event</label>
          <AlbumSelect id="up-event" value={album} season={season} source={source} onChange={setAlbum} />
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
        season, newest first, then by event, with the latest uploads at the top. You can choose several photos at once, up to <span className="num">{MAX_AT_ONCE}</span>; they are made
        smaller before upload. To change the order, drag a photo to its new place (on a phone, press and hold it first).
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="eyebrow text-ink-soft">{a.name} <span className="num">({a.photos.length})</span></p>
                    {selecting && (() => {
                      const ids = a.photos.map((g) => g.id);
                      const all = ids.every((id) => chosen.has(id));
                      return <button type="button" className="btn btn-ghost" onClick={() => setMany(ids, !all)} aria-label={`${all ? 'Unselect' : 'Select'} all photos in ${where}`}>{all ? 'Unselect all' : 'Select all'}</button>;
                    })()}
                  </div>
                  <AlbumGrid photos={a.photos} where={where} source={source} picking={picking} onMove={(from, to) => void move(a.photos, from, to)} />
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {selecting && (
        <div className="sticky bottom-4 z-20 panel shadow-xl p-3 pl-5 flex flex-wrap items-center justify-between gap-3" role="region" aria-label="Selected photos">
          <p className="num" aria-live="polite">{picked.length ? `${picked.length} selected` : 'Tap photos to select them'}</p>
          <div className="flex flex-wrap gap-2">
            {picked.length > 0 && <button type="button" className="btn btn-ghost" onClick={() => setChosen(new Set())}>Clear</button>}
            <button type="button" className="btn btn-danger" disabled={!picked.length || deleting} onClick={() => void deleteChosen()}>
              {deleting ? <Spinner label="Deleting" /> : <Trash2 aria-hidden />} Delete{picked.length ? ` ${picked.length}` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
