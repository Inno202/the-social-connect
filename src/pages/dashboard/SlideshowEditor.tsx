import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Images, Trash2, Upload } from 'lucide-react';
import { posterImg, useGallery } from '../../lib/data';
import { DEFAULT_CONTENT, LIMITS, type HeroSlide } from '../../lib/content';
import { checkImage, uploadImage, uploadsReady, place } from '../../lib/cloudinary';
import { latestUploads } from '../../lib/homeGallery';
import { slideImg } from '../../components/HeroSlideshow';
import { Dialog, Spinner, confirmAction, toast } from '../../components/ui';

function move<T>(list: T[], i: number, by: number): T[] {
  const next = [...list];
  const j = i + by;
  if (j < 0 || j >= next.length) return list;
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * Site content → Home slideshow: the photos as numbered tiles in two rows of four (play order), each with move earlier,
 * move later and remove; empty places show as dashed tiles. Photos are added by uploading from the device or by
 * choosing from the gallery in a pop-up, so the page no longer lists every gallery photo.
 */
export function SlideshowEditor({ slides, onChange }: { slides: HeroSlide[]; onChange: (next: HeroSlide[]) => void }) {
  const gallery = useGallery();
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const photos = useMemo(() => latestUploads(gallery ?? []).filter((g) => posterImg(g.src)), [gallery]);
  const room = LIMITS.slides - slides.length;
  const on = (src: string) => slides.some((h) => h.src === src);

  const toggle = (src: string, alt: string) => {
    if (on(src)) onChange(slides.filter((h) => h.src !== src));
    else if (room > 0) onChange([...slides, { src, alt }]);
    else toast(`The slideshow takes up to ${LIMITS.slides} photos. Remove one first.`, 'error');
  };

  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.length > room) toast(room ? `Adding the first ${room}: the slideshow takes up to ${LIMITS.slides} photos.` : `The slideshow takes up to ${LIMITS.slides} photos. Remove one first.`, 'error');
    const list = files.slice(0, Math.max(room, 0));
    let next = slides;
    for (let i = 0; i < list.length; i++) {
      setUploading(list.length > 1 ? `${i + 1} of ${list.length}` : '');
      const bad = checkImage(list[i]);
      if (bad) { toast(`${list[i].name}: ${bad}`, 'error'); continue; }
      try {
        const src = await uploadImage(list[i], place.slides());
        next = [...next, { src, alt: 'MSB Events' }];
        onChange(next);
      } catch (err) { toast(`${list[i].name}: ${(err as Error).message || 'could not be uploaded.'}`, 'error'); }
    }
    setUploading(null);
    if (next.length > slides.length) toast('Added. Save changes to show it in the slideshow.');
  }

  return (
    <section className="panel p-6 space-y-5" aria-labelledby="sc-slides">
      <div className="flex items-center justify-between gap-3">
        <h3 id="sc-slides" className="t-card">Home slideshow</h3>
        <span className="pill bg-ink text-lime num shrink-0">{slides.length} of {LIMITS.slides}</span>
      </div>
      <p className="text-sm text-ink-soft">
        The slideshow at the top of the home page plays these photos in number order, starting with 1. Use the arrows under a photo
        to move it earlier or later, and the bin to take it out. Add photos from your device or from the gallery. Wide photos with the
        subject in the middle work best. Save changes at the bottom of the page to show them on the site.
      </p>

      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Slideshow order">
        {Array.from({ length: LIMITS.slides }, (_, i) => {
          const h = slides[i];
          if (!h) {
            return (
              <li key={`empty-${i}`} className="min-w-0">
                <div className="relative aspect-video rounded-xl border-2 border-dashed border-line grid place-items-center text-sm text-ink-soft">
                  <span className="absolute top-1.5 left-1.5 min-w-[26px] h-[26px] px-1 rounded-full bg-mist text-ink-soft text-sm font-bold grid place-items-center num" aria-hidden>{i + 1}</span>
                  Empty
                </div>
              </li>
            );
          }
          const img = slideImg(h.src);
          return (
            <li key={h.src} className="min-w-0" data-slide>
              <div className="relative aspect-video rounded-xl overflow-hidden bg-ink">
                {img.src && <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 640px) 25vw, 50vw" alt={h.alt} className="w-full h-full object-cover" loading="lazy" decoding="async" />}
                <span className="absolute top-1.5 left-1.5 min-w-[26px] h-[26px] px-1 rounded-full bg-ink text-lime text-sm font-bold grid place-items-center num" aria-hidden>{i + 1}</span>
              </div>
              <div className="mt-1 flex justify-center">
                <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move slide ${i + 1} earlier`} disabled={i === 0} onClick={() => onChange(move(slides, i, -1))}><ArrowLeft aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Move slide ${i + 1} later`} disabled={i === slides.length - 1} onClick={() => onChange(move(slides, i, 1))}><ArrowRight aria-hidden /></button>
                <button type="button" className="icon-btn icon-btn-danger" aria-label={`Remove slide ${i + 1}`} disabled={slides.length === 1} onClick={() => onChange(slides.filter((_, k) => k !== i))}><Trash2 aria-hidden /></button>
              </div>
            </li>
          );
        })}
      </ol>
      {slides.length === 1 && <p className="text-sm text-ink-soft">The slideshow needs at least one photo, so the last one cannot be removed.</p>}

      <div className="even-row [--even-min:13rem]">
        <label className="btn btn-outline" aria-disabled={!uploadsReady || uploading !== null || room <= 0}>
          {uploading !== null ? <Spinner label="Uploading" /> : <Upload className="size-5" aria-hidden />}
          {uploading ? `Uploading ${uploading}` : uploading === '' ? 'Uploading' : 'Upload from device'}
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Upload slideshow photos from this device"
            disabled={!uploadsReady || uploading !== null || room <= 0}
            onChange={(ev) => { const f = [...(ev.target.files ?? [])]; ev.target.value = ''; void upload(f); }} />
        </label>
        <button type="button" className="btn btn-outline" onClick={() => setPicking(true)}><Images className="size-5" aria-hidden /> Choose from gallery</button>
      </div>
      {room <= 0 && <p className="text-sm text-ink-soft">The slideshow is full. Remove a photo to add another.</p>}
      <button type="button" className="btn btn-ghost" onClick={async () => { if (await confirmAction({ title: 'Use the original six photos?', message: 'Your slideshow is replaced by the original photos when you save.', confirmLabel: 'Use original' })) onChange(DEFAULT_CONTENT.heroSlides); }}>Use the original six photos</button>

      <Dialog open={picking} onClose={() => setPicking(false)} title="Choose from the gallery" fill
        footer={<button type="button" className="btn btn-primary btn-block" onClick={() => setPicking(false)}>Done</button>}>
        <p className="text-sm text-ink-soft">Tap a photo to add it to the slideshow or take it out. Newest uploads first. <span className="num font-semibold">{slides.length} of {LIMITS.slides}</span> chosen.</p>
        <ul className="mt-3 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2" aria-label="Gallery photos">
          {photos.map((g) => {
            const img = posterImg(g.src)!;
            const at = slides.findIndex((h) => h.src === g.src);
            return (
              <li key={g.id}>
                <button type="button" aria-pressed={at >= 0} onClick={() => toggle(g.src, g.alt)} className={`tap-card frame aspect-square relative block w-full ring-4 ${at >= 0 ? 'ring-leaf' : 'ring-transparent'}`} aria-label={`${at >= 0 ? 'Remove from' : 'Add to'} slideshow: ${g.alt || 'photo'}`}>
                  <img src={img.src} srcSet={img.srcSet} sizes="(min-width: 1024px) 180px, 33vw" alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
                  {at >= 0 && <span className="absolute top-1 right-1 pill bg-leaf text-white num">{at + 1}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {gallery && photos.length === 0 && <p className="mt-3 text-sm text-ink-soft">No gallery photos yet. Add some in Dashboard → Gallery, or upload from your device.</p>}
      </Dialog>
    </section>
  );
}
