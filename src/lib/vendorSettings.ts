import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

/**
 * Whether stall applications are open (`content/vendors`). Admins open and close them in Dashboard → Vendors, with an
 * optional note shown on the Become a vendor page while closed. With no document, applications are open. The database
 * rules refuse new applications while closed (firestore.rules).
 */
export interface VendorSettings { open: boolean; note: string }

const OPEN: VendorSettings = { open: true, note: '' };
const CACHE = 'msb-vendor-settings';

function cached(): VendorSettings | null {
  try { const v = localStorage.getItem(CACHE); return v ? (JSON.parse(v) as VendorSettings) : null; } catch { return null; }
}

/** Live settings; null until known (the last known value is used straight away on a return visit). */
export function useVendorSettings(): VendorSettings | null {
  const [s, setS] = useState<VendorSettings | null>(() => (typeof window === 'undefined' ? null : cached()));
  useEffect(() => {
    if (!db) { setS(OPEN); return; }
    return onSnapshot(
      doc(db, 'content', 'vendors'),
      (d) => {
        const x = d.exists() ? (d.data() as Partial<VendorSettings>) : null;
        const next = { open: x?.open !== false, note: typeof x?.note === 'string' ? x.note : '' };
        setS(next);
        try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* storage blocked */ }
      },
      () => setS((v) => v ?? OPEN),
    );
  }, []);
  return s;
}

export async function saveVendorSettings(next: VendorSettings): Promise<void> {
  if (!db || !auth?.currentUser) throw new Error('Not signed in');
  await setDoc(doc(db, 'content', 'vendors'), { open: next.open, note: next.note.trim().slice(0, 300), updatedBy: auth.currentUser.uid, updatedAt: serverTimestamp() });
}
