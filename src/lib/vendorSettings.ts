import { useEffect, useState } from 'react';
import { Timestamp, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

/**
 * Whether stall applications are open (`content/vendors`). Admins open and close them in Dashboard → Vendors, can limit
 * them to a time period (opens / closes, either optional), and can leave a note shown on the Become a vendor page
 * while they are not open. With no document, applications are open. The database rules apply the same check, so the
 * page and the rules agree (firestore.rules).
 */
export interface VendorSettings { open: boolean; note: string; opensAt: number | null; closesAt: number | null }

/** Where applications stand right now. */
export type VendorPhase = 'open' | 'closed' | 'before' | 'after';

const OPEN: VendorSettings = { open: true, note: '', opensAt: null, closesAt: null };
const CACHE = 'msb-vendor-settings';

export function vendorPhase(s: VendorSettings, now = Date.now()): VendorPhase {
  if (!s.open) return 'closed';
  if (s.opensAt !== null && now < s.opensAt) return 'before';
  if (s.closesAt !== null && now >= s.closesAt) return 'after';
  return 'open';
}

/** "Sat 1 Mar 2027, 08:00" in South African time. */
export function saDateTime(ms: number): string {
  return new Date(ms).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

function cached(): VendorSettings | null {
  try { const v = localStorage.getItem(CACHE); return v ? { ...OPEN, ...(JSON.parse(v) as Partial<VendorSettings>) } : null; } catch { return null; }
}
const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);

/**
 * Live settings and the phase right now (re-checked every 15 seconds, so the page opens and closes on time).
 * `settings` is null until known (the last known value is used straight away on a return visit).
 */
export function useVendorSettings(): { settings: VendorSettings | null; phase: VendorPhase | null } {
  const [s, setS] = useState<VendorSettings | null>(() => (typeof window === 'undefined' ? null : cached()));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!db) { setS(OPEN); return; }
    return onSnapshot(
      doc(db, 'content', 'vendors'),
      (d) => {
        const x = d.exists() ? d.data() : null;
        const next: VendorSettings = { open: x?.open !== false, note: typeof x?.note === 'string' ? x.note : '', opensAt: ms(x?.opensAt), closesAt: ms(x?.closesAt) };
        setS(next);
        try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* storage blocked */ }
      },
      () => setS((v) => v ?? OPEN),
    );
  }, []);
  const timed = !!s && s.open && (s.opensAt !== null || s.closesAt !== null);
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [timed]);
  return { settings: s, phase: s ? vendorPhase(s, now) : null };
}

export async function saveVendorSettings(next: VendorSettings): Promise<void> {
  if (!db || !auth?.currentUser) throw new Error('Not signed in');
  await setDoc(doc(db, 'content', 'vendors'), {
    open: next.open,
    note: next.note.trim().slice(0, 300),
    opensAt: next.opensAt !== null ? Timestamp.fromMillis(next.opensAt) : null,
    closesAt: next.closesAt !== null ? Timestamp.fromMillis(next.closesAt) : null,
    updatedBy: auth.currentUser.uid,
    updatedAt: serverTimestamp(),
  });
}

/** `<input type="datetime-local">` value (South African time) ⇄ milliseconds. SA has no daylight saving: UTC+2. */
export function toLocalInput(ms: number | null): string {
  if (ms === null) return '';
  return new Date(ms + 2 * 3600_000).toISOString().slice(0, 16);
}
export function fromLocalInput(v: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}:00+02:00`);
  return Number.isNaN(t) ? null : t;
}
