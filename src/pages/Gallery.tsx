import { useMemo, useState } from 'react';
import { Expand } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { PhotoViewer } from '../components/PhotoViewer';
import { useGallery, posterImg } from '../lib/data';
import { bySeason, photoCaption } from '../lib/gallery';
import { useTitle } from '../lib/useTitle';
import { useMediaVersion } from '../lib/media';

/** Photos by season (newest first), then by event, as staff file them in Dashboard → Gallery. */
export default function Gallery() {
  useMediaVersion(); // re-render when a photo stored in the database arrives
  useTitle('Gallery');
  const items = useGallery(true);
  const seasons = useMemo(() => bySeason(items ?? []), [items]);
  const [season, setSeason] = useState<number | 'all'>('all');
  const [open, setOpen] = useState<number | null>(null);

  const shown = seasons.filter((s) => season === 'all' || s.year === season);
  // One list for the viewer, in page order, so its arrows run through everything shown.
  const flat = shown.flatMap((s) => s.albums.flatMap((a) => a.photos));
  const photos = flat.map((g) => {
    const img = posterImg(g.src);
    return { src: img?.src ?? '', srcSet: img?.srcSet, alt: g.alt, caption: photoCaption(g) };
  });
  let n = 0;

  return (
    <>
      <PageHero title="Gallery" photo="/photos/festival-aerial-night" position="center 55%" />
      <div className="wrap py-12 md:py-16">
        {seasons.length > 1 && (
          <div role="group" aria-label="Season" className="even-row [--even-min:7rem] mb-12" data-chips>
            {(['all', ...seasons.map((s) => s.year)] as const).map((s) => (
              <button key={s} type="button" className="btn btn-chip num" aria-pressed={season === s} onClick={() => { setSeason(s); setOpen(null); }}>
                {s === 'all' ? 'All seasons' : s || 'More photos'}
              </button>
            ))}
          </div>
        )}
        {!items && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3" aria-hidden>
            {Array.from({ length: 8 }, (_, k) => <div key={k} className="aspect-square rounded-[var(--radius-xl)] bg-mist animate-pulse" />)}
          </div>
        )}
        {items && items.length === 0 && <p className="text-ink-soft">Photos from our events will appear here.</p>}
        <div className="space-y-16 md:space-y-20">
          {shown.map((s) => (
            <section key={s.year} aria-labelledby={`season-${s.year}`}>
              <h2 id={`season-${s.year}`} className="t-section mb-6">
                {s.year ? <>Season <span className="text-leaf num">{s.year}</span></> : <>More <span className="text-leaf">photos</span></>}
              </h2>
              <div className="space-y-10">
                {s.albums.map((a, k) => (
                  <section key={a.name} aria-labelledby={`album-${s.year}-${k}`}>
                    <h3 id={`album-${s.year}-${k}`} className="t-card mb-4">{a.name}</h3>
                    <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                      {a.photos.map((g) => {
                        const i = n++;
                        const img = posterImg(g.src);
                        return (
                          <li key={g.id}>
                            <button type="button" onClick={() => setOpen(i)} className="tap-card zoomable group frame aspect-square relative" aria-label={`Open photo: ${g.alt}`}>
                              <img src={photos[i].src} srcSet={photos[i].srcSet} sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw" width={img?.width} height={img?.height} alt={g.alt} loading="lazy" decoding="async" className="photo-zoom w-full h-full object-cover" />
                              <span className="zoom-hint icon-btn icon-btn-glass absolute top-2 right-2" aria-hidden><Expand /></span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
      {open !== null && photos[open] && <PhotoViewer photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}
