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

/** Shrinks a photo until it fits: WebP where the browser can make it, JPEG otherwise.
 *  Defaults suit posters and gallery photos; stall photos ask for less (`sides`, `maxChars`). */
export async function compressImage(file: Blob, opts: { sides?: number[]; maxChars?: number } = {}): Promise<MediaItem> {
  const maxChars = opts.maxChars ?? MAX_CHARS;
  for (const side of opts.sides ?? [1600, 1280, 1024, 800]) {
    const c = await toCanvas(file, side);
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      let data = c.toDataURL('image/webp', q);
      if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', q);
      if (data.length <= maxChars) return { data, w: c.width, h: c.height };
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

// ---- Photos baked into files when the site is published ----
// The publish step copies the photos used as event posters out of the database into files (/media/<id>.webp), and
// lists them in the page. Those show straight away with the page, like the built-in posters, with no database wait.
// `posters` maps each event to its live poster, so the pre-built page already shows the right one.
export interface BakedMedia { files: Record<string, { path: string; w: number; h: number }>; posters: Record<string, string> }
function readBaked(): BakedMedia {
  const empty: BakedMedia = { files: {}, posters: {} };
  try {
    const raw = typeof document === 'undefined'
      ? (globalThis as { __MSB_MEDIA__?: unknown }).__MSB_MEDIA__
      : JSON.parse(document.getElementById('msb-media')?.textContent || 'null');
    const b = raw as Partial<BakedMedia> | null;
    return b && typeof b === 'object' ? { files: b.files ?? {}, posters: b.posters ?? {} } : empty;
  } catch { return empty; }
}
export const BAKED: BakedMedia = readBaked();

// Sizes of photos seen before, so a loading placeholder already has the photo's shape on the next visit.
const DIMS_KEY = 'msb-media-dims';
function readDims(): Record<string, [number, number]> {
  try { return JSON.parse(localStorage.getItem(DIMS_KEY) || '{}'); } catch { return {}; }
}
function rememberDims(id: string, w: number, h: number) {
  if (!w || !h) return;
  try {
    const all = readDims();
    all[id] = [w, h];
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete all[k];
    localStorage.setItem(DIMS_KEY, JSON.stringify(all));
  } catch { /* private mode: no memory, the placeholder uses a poster shape */ }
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
      const item = d && typeof d.data === 'string' && /^data:image\/(webp|jpeg|png);base64,/.test(d.data) ? { data: d.data, w: Number(d.w) || 0, h: Number(d.h) || 0 } : null;
      cache.set(id, item);
      if (item) rememberDims(id, item.w, item.h);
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
  const baked = BAKED.files[m[1]];
  if (baked) return { src: import.meta.env.BASE_URL.replace(/\/$/, '') + baked.path, width: baked.w || undefined, height: baked.h || undefined };
  const hit = cache.get(m[1]);
  if (hit === undefined) { if (typeof window !== 'undefined') void load(m[1]); return null; }
  return hit ? { src: hit.data, width: hit.w || undefined, height: hit.h || undefined } : null;
}

/** Whether a stored photo is ready to show, still on its way, or missing (deleted or unreadable). */
export function mediaStatus(ref: string): 'ready' | 'loading' | 'missing' {
  const m = MEDIA_RE.exec(ref);
  if (!m) return 'missing';
  if (BAKED.files[m[1]]) return 'ready';
  const hit = cache.get(m[1]);
  if (hit === undefined) { if (typeof window !== 'undefined') void load(m[1]); return 'loading'; }
  return hit ? 'ready' : 'missing';
}

/** The shape (width / height) of a stored photo if known, so its placeholder matches. */
export function mediaRatio(ref: string): number | null {
  const m = MEDIA_RE.exec(ref);
  if (!m) return null;
  const b = BAKED.files[m[1]] ?? cache.get(m[1]);
  if (b && b.w && b.h) return b.w / b.h;
  if (typeof window === 'undefined') return null;
  const d = readDims()[m[1]];
  return d ? d[0] / d[1] : null;
}

/** Waits for a stored photo (used before making a ticket PDF). */
export async function ensureMedia(ref: string): Promise<void> {
  const m = MEDIA_RE.exec(ref);
  if (m && !BAKED.files[m[1]]) await load(m[1]);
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
