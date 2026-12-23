import { useEffect, useRef, useState } from 'react';
import { posterImg } from '../lib/data';
import { SummerBlowMark } from './SummerBlowMark';
import type { MsbEvent } from '../lib/types';
import { MEDIA_RE, mediaRatio, mediaStatus, useMediaVersion } from '../lib/media';

/** Whether a poster can show now, is still on its way (an uploaded one loading from the database), or there is none. */
export function posterState(poster: string): 'ready' | 'loading' | 'none' {
  if (!poster) return 'none';
  if (MEDIA_RE.test(poster)) {
    const s = mediaStatus(poster);
    return s === 'missing' ? 'none' : s;
  }
  return posterImg(poster) ? 'ready' : 'none';
}

/** The shape to keep for a poster that is still loading: its own if seen before, otherwise a poster shape. */
export function posterRatio(poster: string): number {
  return mediaRatio(poster) ?? 4 / 5;
}

// The one loading picture: the Matjhabeng Summer Blow logo (drawn in the page, so it needs no download), shown faded
// and gently pulsing while any event's poster arrives.

/**
 * The single loading state for a poster: a soft shimmering block with the faded Summer Blow logo, never
 * the coloured name tile, so a refresh goes straight from this to the real poster. Fills its frame; pass `ratio` to
 * give it the poster's shape where the frame follows the poster.
 */
export function PosterSkeleton({ ratio, className = '', backdrop = false }: { eventId?: string; ratio?: number; className?: string; backdrop?: boolean }) {
  const pos = backdrop ? 'absolute inset-0' : `relative w-full ${ratio ? '' : 'h-full'}`;
  return (
    <div className={`skeleton ${pos} grid place-items-center overflow-hidden ${className}`} style={ratio && !backdrop ? { aspectRatio: String(ratio) } : undefined} {...(backdrop ? { 'aria-hidden': true } : { role: 'status', 'aria-label': 'Loading the poster' })}>
      <SummerBlowMark className="skeleton-logo w-[72%] h-auto text-leaf" />
    </div>
  );
}

/** Tracks whether a picture has arrived (also when it arrived before the page came to life), to drop its skeleton. */
export function useImgLoaded() {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { const i = ref.current; if (i?.complete && i.naturalWidth) setLoaded(true); }, []);
  return { ref, loaded, onLoad: () => setLoaded(true) };
}

/**
 * The event's own poster, filling its (fixed aspect ratio) frame. Without one, the same soft block as the loading
 * state, held still, with the faded Summer Blow logo. `sizes` tells the browser which srcset width to fetch.
 */
export function Poster({
  event, sizes = '(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw', className = '', eager = false, fit = 'cover',
}: { event: Pick<MsbEvent, 'poster' | 'title' | 'shortTitle'> & { id?: string }; sizes?: string; className?: string; eager?: boolean; fit?: 'cover' | 'contain' }) {
  useMediaVersion(); // re-render when a photo stored in the database arrives
  const { ref, loaded, onLoad } = useImgLoaded();
  const state = posterState(event.poster);
  if (state === 'loading') return <PosterSkeleton eventId={event.id} className={className} />;
  const img = state === 'ready' ? posterImg(event.poster) : null;
  if (!img) {
    return (
      <div className={`@container w-full h-full grid place-items-center p-[8%] text-center overflow-hidden bg-mist ${className}`} role="img" aria-label={`${event.title} (poster coming soon)`}>
        <SummerBlowMark className="w-[72%] h-auto text-leaf opacity-50" />
      </div>
    );
  }
  return (
    <div className="relative w-full h-full">
      {!loaded && <PosterSkeleton eventId={event.id} backdrop />}
      <img
        ref={ref}
        onLoad={onLoad}
        src={img.src}
        srcSet={img.srcSet}
        sizes={sizes}
        width={img.width}
        height={img.height}
        alt={`${event.title} poster`}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className={`relative w-full h-full ${fit === 'contain' ? 'object-contain object-center' : 'object-cover object-top'} ${className}`}
      />
    </div>
  );
}
