import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { GalleryItem } from './types';

/**
 * The four photos in the Gallery section on Home (`content/homeGallery`). By default ('recent') they are the four
 * latest uploads; in Site content an admin can choose up to four photos instead ('chosen'), and any empty places are
 * filled with the latest uploads. Event posters in the gallery are left out, since posters already show above.
 */
export interface HomeGallery { mode: 'recent' | 'chosen'; ids: string[] }
export const HOME_GALLERY_SIZE = 4;
const DEFAULT: HomeGallery = { mode: 'recent', ids: [] };
const CACHE = 'msb-home-gallery';

const isPoster = (g: GalleryItem) => g.src.startsWith('/posters/');

/** Newest first: photos with an upload time by that time; older photos (no time recorded) after them, top of the gallery first. */
export function latestUploads(items: GalleryItem[]): GalleryItem[] {
  return items.filter((g) => !isPoster(g)).sort((a, b) => {
    if (a.added !== undefined || b.added !== undefined) return (b.added ?? -Infinity) - (a.added ?? -Infinity);
    return a.order - b.order;
  });
}

export function pickHomeGallery(items: GalleryItem[], s: HomeGallery): GalleryItem[] {
  const latest = latestUploads(items);
  if (s.mode !== 'chosen') return latest.slice(0, HOME_GALLERY_SIZE);
  const chosen = s.ids.map((id) => items.find((g) => g.id === id)).filter((g): g is GalleryItem => !!g);
  const fill = latest.filter((g) => !chosen.includes(g));
  return [...chosen, ...fill].slice(0, HOME_GALLERY_SIZE);
}

function cached(): HomeGallery | null {
  try { const v = localStorage.getItem(CACHE); return v ? (JSON.parse(v) as HomeGallery) : null; } catch { return null; }
}

/** Live setting; the last known value straight away on a return visit, else the default (latest uploads). */
export function useHomeGallery(): HomeGallery {
  const [s, setS] = useState<HomeGallery>(() => (typeof window === 'undefined' ? DEFAULT : cached() ?? DEFAULT));
  useEffect(() => {
    if (!db) return;
    return onSnapshot(
      doc(db, 'content', 'homeGallery'),
      (d) => {
        const x = d.exists() ? d.data() : null;
        const next: HomeGallery = x?.mode === 'chosen' && Array.isArray(x.ids)
          ? { mode: 'chosen', ids: x.ids.filter((i: unknown): i is string => typeof i === 'string').slice(0, HOME_GALLERY_SIZE) }
          : DEFAULT;
        setS(next);
        try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* storage blocked */ }
      },
      () => undefined,
    );
  }, []);
  return s;
}

export async function saveHomeGallery(next: HomeGallery): Promise<void> {
  if (!db || !auth?.currentUser) throw new Error('Not signed in');
  await setDoc(doc(db, 'content', 'homeGallery'), {
    mode: next.mode,
    ids: next.mode === 'chosen' ? next.ids.slice(0, HOME_GALLERY_SIZE) : [],
    updatedBy: auth.currentUser.uid,
    updatedAt: serverTimestamp(),
  });
}
