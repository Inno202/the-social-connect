import { useEffect, useRef, useState } from 'react';
import { EllipsisVertical, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { checkImage } from '../lib/cloudinary';
import type { MediaItem } from '../lib/media';
import { MAX_STALL_PHOTOS, shrinkStallPhoto, useStallPhotos } from '../lib/stallPhotos';
import { PhotoViewer } from './PhotoViewer';
import { Skeleton, Spinner } from './ui';

const ACCEPT = 'image/jpeg,image/png,image/webp';

/**
 * Photo picker on the Become a vendor page. The photos stay in the page (already shrunk) until the application is
 * sent, so each one can be replaced or removed until then.
 */
export function StallPhotoPicker({ photos, onChange }: { photos: MediaItem[]; onChange: (p: MediaItem[]) => void }) {
  const addRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | 'add' | null>(null);
  const [error, setError] = useState('');
  // The photo whose ⋮ menu is open (Replace / Remove).
  const [menu, setMenu] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (menu === null) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus();
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest('[data-photo-menu]')) setMenu(null); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [menu]);
  const closeMenu = (i: number) => {
    setMenu(null);
    document.getElementById(`photo-menu-btn-${i}`)?.focus();
  };
  const left = MAX_STALL_PHOTOS - photos.length;

  async function shrinkAll(files: File[]): Promise<MediaItem[]> {
    const out: MediaItem[] = [];
    for (const f of files) {
      const bad = checkImage(f);
      if (bad) { setError(`${f.name}: ${bad}`); continue; }
      try { out.push(await shrinkStallPhoto(f)); } catch { setError(`${f.name} could not be read. Try another photo.`); }
    }
    return out;
  }

  async function add(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setError('');
    if (files.length > left) setError(`You can add up to ${MAX_STALL_PHOTOS} photos, so only the first ${left} ${left === 1 ? 'was' : 'were'} added.`);
    setBusy('add');
    const items = await shrinkAll(files.slice(0, left));
    setBusy(null);
    if (items.length) onChange([...photos, ...items].slice(0, MAX_STALL_PHOTOS));
  }

  async function replace(list: FileList | null) {
    const f = list?.[0];
    const i = replacing;
    if (!f || i === null) return;
    setError('');
    setBusy(i);
    const [item] = await shrinkAll([f]);
    setBusy(null);
    if (item) onChange(photos.map((p, j) => (j === i ? item : p)));
  }

  return (
    <div>
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-4" aria-label="Your photos">
        {photos.map((p, i) => (
          <li key={i} className="min-w-0">
            <div className={`relative ${menu === i ? 'z-20' : ''}`} data-photo-menu>
              <div className="relative overflow-hidden rounded-2xl bg-mist aspect-[4/3]">
                <img src={p.data} width={p.w} height={p.h} alt={`Stall photo ${i + 1}`} className="size-full object-cover" />
                {busy === i && <div className="absolute inset-0 grid place-items-center bg-ink/50"><Spinner className="size-6 text-white" label={`Replacing photo ${i + 1}`} /></div>}
              </div>
              {/* 44 px tap area, with a smaller round button drawn inside it. */}
              <button
                id={`photo-menu-btn-${i}`}
                type="button"
                className="absolute top-0 right-0 size-[44px] grid place-items-center group disabled:opacity-40"
                aria-label={`Options for photo ${i + 1}`}
                aria-haspopup="menu"
                aria-expanded={menu === i}
                aria-controls={menu === i ? `photo-menu-${i}` : undefined}
                disabled={busy !== null}
                onClick={() => setMenu(menu === i ? null : i)}
              >
                <span className="size-8 grid place-items-center rounded-full bg-ink/70 text-white shadow-sm transition group-hover:bg-ink group-active:scale-95">
                  <EllipsisVertical className="size-4" aria-hidden />
                </span>
              </button>
              {menu === i && (
                <div
                  ref={menuRef}
                  id={`photo-menu-${i}`}
                  role="menu"
                  aria-label={`Photo ${i + 1}`}
                  className="absolute top-[44px] right-2 z-10 min-w-36 rounded-xl bg-white p-1 shadow-lg ring-1 ring-ink/10 toast-in"
                  onKeyDown={(e) => {
                    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? []);
                    const at = items.indexOf(document.activeElement as HTMLButtonElement);
                    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(i); }
                    if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
                    if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
                  }}
                >
                  <button type="button" role="menuitem" className="flex w-full min-h-[44px] items-center gap-2 rounded-lg px-3 text-left font-semibold hover:bg-mist focus-visible:bg-mist"
                    onClick={() => { setMenu(null); setReplacing(i); replaceRef.current?.click(); }}>
                    <RefreshCw className="size-4" aria-hidden /> Replace
                  </button>
                  <button type="button" role="menuitem" className="flex w-full min-h-[44px] items-center gap-2 rounded-lg px-3 text-left font-semibold text-danger hover:bg-mist focus-visible:bg-mist"
                    onClick={() => { setMenu(null); setError(''); onChange(photos.filter((_, j) => j !== i)); document.getElementById('photos')?.focus(); }}>
                    <Trash2 className="size-4" aria-hidden /> Remove
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
        {left > 0 && (
          <li className="min-w-0">
            <button type="button" id="photos" className="w-full aspect-[4/3] rounded-2xl border-2 border-dashed border-ink/25 bg-white grid place-content-center justify-items-center gap-2 px-3 text-center hover:border-ink/50 transition-colors disabled:opacity-60"
              disabled={busy !== null} onClick={() => addRef.current?.click()} aria-describedby="photos-help">
              {busy === 'add' ? <Spinner className="size-6" label="Preparing your photos" /> : <ImagePlus className="size-7 text-leaf" aria-hidden />}
              <span className="font-semibold">{photos.length ? 'Add more' : 'Add photos'}</span>
              <span className="text-sm text-ink-soft num">{photos.length} of {MAX_STALL_PHOTOS}</span>
            </button>
          </li>
        )}
      </ul>
      <input ref={addRef} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <input ref={replaceRef} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void replace(e.target.files); e.target.value = ''; }} />
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/** The photos sent with an application, as thumbnails that open full screen (dashboard review and "Your applications"). */
export function StallPhotos({ appId, name }: { appId: string; name: string }) {
  const photos = useStallPhotos(db, appId);
  const [open, setOpen] = useState<number | null>(null);
  if (photos === null) return <Skeleton className="h-20" />;
  if (!photos.length) return null;
  const alt = (i: number) => `${name}: photo ${i + 1} of ${photos.length}`;
  return (
    <>
      <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2" aria-label={`Photos from ${name}`}>
        {photos.map((p, i) => (
          <li key={i} className="min-w-0">
            <button type="button" className="block w-full overflow-hidden rounded-xl bg-mist aspect-square group" aria-label={`Open ${alt(i)}`} onClick={() => setOpen(i)}>
              <img src={p.data} width={p.w} height={p.h} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <PhotoViewer photos={photos.map((p, i) => ({ src: p.data, alt: alt(i) }))} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
