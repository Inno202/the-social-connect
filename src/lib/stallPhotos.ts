import { useEffect, useState } from 'react';
import { collection, doc, getDocs, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import { compressImage, type MediaItem } from './media';

/**
 * Stall photos on vendor applications: up to 5, shrunk in the browser to at most 1280 px and about 210 KB, and saved
 * privately under `vendorApplications/<id>/photos/0..4` right after the application is sent. Only event staff and the
 * vendor who applied can see them, nobody can change them, and admins delete them with the application
 * (firestore.rules). Until the application is sent they live only in the page, so the vendor can replace or remove them.
 */

export const MAX_STALL_PHOTOS = 5;
/** Stays under the 300,000-character limit in the rules. */
const MAX_CHARS = 280_000;

export const shrinkStallPhoto = (file: Blob): Promise<MediaItem> => compressImage(file, { sides: [1280, 1024, 800, 640], maxChars: MAX_CHARS });

/** Saves the photos in order (0, 1, 2 …). Throws if any could not be saved. */
export async function saveStallPhotos(db: Firestore, appId: string, photos: MediaItem[]): Promise<void> {
  await Promise.all(photos.slice(0, MAX_STALL_PHOTOS).map((p, i) =>
    setDoc(doc(db, 'vendorApplications', appId, 'photos', String(i)), { data: p.data, w: p.w, h: p.h, createdAt: serverTimestamp() })));
}

/** Ids of the saved photos, so an admin can delete them along with the application. */
export async function stallPhotoIds(db: Firestore, appId: string): Promise<string[]> {
  return (await getDocs(collection(db, 'vendorApplications', appId, 'photos'))).docs.map((d) => d.id);
}

/** The photos saved with one application, in order (null while loading; [] if none or not allowed to see them). */
export function useStallPhotos(db: Firestore | null | undefined, appId: string): MediaItem[] | null {
  const [photos, setPhotos] = useState<MediaItem[] | null>(null);
  useEffect(() => {
    if (!db) { setPhotos([]); return; }
    let live = true;
    getDocs(collection(db, 'vendorApplications', appId, 'photos'))
      .then((s) => live && setPhotos(s.docs.sort((a, b) => Number(a.id) - Number(b.id)).map((d) => d.data() as MediaItem)))
      .catch(() => live && setPhotos([]));
    return () => { live = false; };
  }, [db, appId]);
  return photos;
}
