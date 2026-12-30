import { db } from './firebase';
import { MEDIA_RE, saveMedia } from './media';

const cloud = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined;
const preset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined;

export const cloudinaryReady = Boolean(cloud && preset);
/** Uploads always work: to Cloudinary when it is set up, otherwise stored in the database (src/lib/media.ts). */
export const uploadsReady = cloudinaryReady || Boolean(db);
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BYTES = 8 * 1024 * 1024;

export function checkImage(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP image.';
  if (file.size > MAX_BYTES) return 'Images must be smaller than 8 MB.';
  return null;
}

/** The main Cloudinary folder. Every upload goes into a subfolder of it (see `mediaFolder`). */
export const MEDIA_ROOT = ((import.meta.env.VITE_CLOUDINARY_FOLDER as string | undefined) || 'msbmedia').replace(/^\/+|\/+$/g, '');

/** Kinds of upload. Each has its own subfolder in Cloudinary (and its own label in the database fallback). */
export type UploadKind = 'posters' | 'gallery' | 'lineup' | 'news';

/** Where an upload goes, inside the main folder:
 *  - event posters: `events/<event>`
 *  - gallery photos: `gallery/<season>/<album>` (`gallery/<album>` when the album has no season)
 *  - news photos: `news`
 *  - site pictures: `site/calendar`, `site/featured`
 *  Each part is made safe for a folder name: lower case, letters, numbers and hyphens. */
export interface UploadPlace { kind: UploadKind; path: (string | number | null | undefined)[] }

function folderPart(v: string | number | null | undefined): string {
  return String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

export function mediaFolder(place: UploadPlace): string {
  const parts = place.path.map(folderPart).filter(Boolean);
  return [MEDIA_ROOT, ...(parts.length ? parts : [place.kind])].join('/');
}

export const place = {
  eventPoster: (event: string): UploadPlace => ({ kind: 'posters', path: ['events', event || 'new-event'] }),
  gallery: (album: string, season?: number | null): UploadPlace => ({ kind: 'gallery', path: ['gallery', season, album || 'general'] }),
  news: (): UploadPlace => ({ kind: 'news', path: ['news'] }),
  site: (part: 'calendar' | 'featured'): UploadPlace => ({ kind: 'posters', path: ['site', part] }),
  /** Home slideshow photos: wide, so they are kept at gallery size. */
  slides: (): UploadPlace => ({ kind: 'gallery', path: ['site', 'slideshow'] }),
};

/** Uploads to the unsigned Cloudinary preset when it is set up, into the subfolder for this kind of photo (see
 *  `mediaFolder`); otherwise shrinks the photo and stores it in the database. Returns the link to save with the
 *  gallery item, event poster or news post. Cloudinary only files a photo in the subfolder if the preset's own
 *  "Asset folder" is left empty; a folder set in an unsigned preset wins over the one the site sends. */
export async function uploadImage(file: File, where: UploadPlace): Promise<string> {
  const problem = checkImage(file);
  if (problem) throw new Error(problem);
  if (!cloudinaryReady) {
    if (!db) throw new Error('Uploads are not available on this copy of the site.');
    return saveMedia(db, file, where.kind);
  }
  const body = new FormData();
  body.append('file', file);
  body.append('upload_preset', preset!);
  body.append('asset_folder', mediaFolder(where));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body });
  if (!res.ok) throw new Error('The upload failed. Try a smaller image.');
  const json = (await res.json()) as { secure_url?: string };
  if (!json.secure_url?.startsWith('https://res.cloudinary.com/')) throw new Error('The upload failed.');
  return json.secure_url;
}

export function isSafeImageUrl(url: string): boolean {
  return /^https:\/\/res\.cloudinary\.com\//.test(url) || /^\/(posters|photos)\/[a-z0-9-]+$/.test(url) || MEDIA_RE.test(url);
}
