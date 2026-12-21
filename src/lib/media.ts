import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp, type Firestore } from 'firebase/firestore';
import { auth, db } from './firebase';

/**
 * Photo uploads without Cloudinary (and without Firebase Storage, which needs the paid plan): the photo is shrunk in
 * the browser to at most 1600 px and about 700 KB, then saved in its own Firestore document, `media/<id>`, and
 * referred to as "media/<id>" wherever a photo link goes (gallery, posters, line-up, news). Anyone can read these;
 * only event staff can add or remove them (firestore.rules). When Cloudinary is set up, uploads go there instead.
 */

export const MEDIA_RE = /^media\/([A-Za-z0-9]{20})$/;
/** Firestore keeps documents under 1 MiB; the photo (as text) stays well below that. */
const MAX_CHARS = 900_000;

export interface MediaItem { data: string; w: number; h: number }

async function toCanvas(file: Blob, maxSide: number): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

/** Shrinks a photo until it fits: WebP where the browser can make it, JPEG otherwise. */
export async function compressImage(file: Blob): Promise<MediaItem> {
  for (const side of [1600, 1280, 1024, 800]) {
    const c = await toCanvas(file, side);
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      let data = c.toDataURL('image/webp', q);
      if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', q);
      if (data.length <= MAX_CHARS) return { data, w: c.width, h: c.height };
    }
  }
  throw new Error('This photo is too detailed to store. Try a smaller photo.');
}

export async function saveMedia(db: Firestore, file: Blob, folder: 'posters' | 'gallery' | 'lineup' | 'news'): Promise<string> {
  const item = await compressImage(file);
  const ref = await addDoc(collection(db, 'media'), { ...item, folder, createdBy: auth?.currentUser?.uid ?? '', createdAt: serverTimestamp() });
  cache.set(ref.id, item);
  emit();
  return `media/${ref.id}`;
}

// ---- Loading and caching stored photos ----
const cache = new Map<string, MediaItem | null>();
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };

function load(id: string): Promise<void> {
  if (cache.has(id)) return Promise.resolve();
  const running = loading.get(id);
  if (running) return running;
  if (!db) return Promise.resolve();
  const p = getDoc(doc(db, 'media', id))
    .then((s) => {
      const d = s.data();
      cache.set(id, d && typeof d.data === 'string' && /^data:image\/(webp|jpeg|png);base64,/.test(d.data) ? { data: d.data, w: Number(d.w) || 0, h: Number(d.h) || 0 } : null);
    })
    .catch(() => { cache.set(id, null); })
    .finally(() => { loading.delete(id); emit(); });
  loading.set(id, p);
  return p;
}

/** The stored photo for "media/<id>", or null while it loads (the hook below re-renders once it is there). */
export function mediaImg(ref: string): { src: string; width?: number; height?: number } | null {
  const m = MEDIA_RE.exec(ref);
  if (!m) return null;
  const hit = cache.get(m[1]);
  if (hit === undefined) { if (typeof window !== 'undefined') void load(m[1]); return null; }
  return hit ? { src: hit.data, width: hit.w || undefined, height: hit.h || undefined } : null;
}

/** Waits for a stored photo (used before making a ticket PDF). */
export async function ensureMedia(ref: string): Promise<void> {
  const m = MEDIA_RE.exec(ref);
  if (m) await load(m[1]);
}

/** Components that show photos call this so they re-render when a stored photo arrives. */
export function useMediaVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return v;
}
