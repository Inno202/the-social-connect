import { useSyncExternalStore } from 'react';
import { doc, getDoc, type Firestore } from 'firebase/firestore';

/**
 * Promo codes live at events/{eventId}/promoCodes/{CODE}. Knowing a code lets anyone look it up; only staff can list
 * them. The Firestore rules recompute the discounted price of every order, so the price worked out here is only for
 * showing: the rules use exactly the same sums (see unitPrice) and refuse anything else.
 */
export interface Promo {
  code: string;
  kind: 'percent' | 'amount';
  /** Percent off (1 to 100), or rands off each ticket. */
  value: number;
  /** How many tickets may use it in total; 0 means no limit. */
  maxUses: number;
  used: number;
  /** Rands given away so far, for the sales report. */
  given: number;
  active: boolean;
  /** Ticket types it works on; empty means all of the event's tickets. */
  typeIds: string[];
  /** Last moment it works (ISO), or null for no end date. */
  endsAt: string | null;
}

export const CODE_RE = /^[A-Z0-9-]{3,20}$/;
export const normaliseCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');

export function toPromo(id: string, d: Record<string, unknown>): Promo {
  const ends = d.endsAt as { toDate?: () => Date } | null | undefined;
  return {
    code: id,
    kind: d.kind === 'amount' ? 'amount' : 'percent',
    value: Number(d.value) || 0,
    maxUses: Number(d.maxUses) || 0,
    used: Number(d.used) || 0,
    given: Number(d.given) || 0,
    active: d.active === true,
    typeIds: Array.isArray(d.typeIds) ? (d.typeIds as string[]) : [],
    endsAt: ends?.toDate ? ends.toDate().toISOString() : typeof d.endsAt === 'string' ? d.endsAt : null,
  };
}

/** The price of one ticket with the code. Same sums as the database rules: whole rands, rounded in the buyer's favour. */
export function unitPrice(price: number, p: Promo | null | undefined, typeId?: string): number {
  if (!p || (typeId && !appliesTo(p, typeId))) return price;
  if (p.kind === 'percent') return price - Math.floor((price * p.value) / 100);
  return price > p.value ? price - p.value : 0;
}

export const appliesTo = (p: Promo, typeId: string) => p.typeIds.length === 0 || p.typeIds.includes(typeId);

export function promoLabel(p: Promo) {
  return p.kind === 'percent' ? (p.value >= 100 ? 'Free' : `${p.value}% off`) : `R${p.value} off each ticket`;
}

export function usesLeft(p: Promo) {
  return p.maxUses === 0 ? Infinity : Math.max(0, p.maxUses - p.used);
}

/** Why the code cannot be used right now, or null when it can. */
export function promoProblem(p: Promo, qty = 1): string | null {
  if (!p.active) return `${p.code} is switched off.`;
  if (p.endsAt && Date.parse(p.endsAt) <= Date.now()) return `${p.code} has ended.`;
  const left = usesLeft(p);
  if (left <= 0) return `${p.code} has been used up.`;
  if (qty > left) return `${p.code} has only ${left} ${left === 1 ? 'ticket' : 'tickets'} left.`;
  return null;
}

/** Looks up a code someone typed for one event. Returns the code, or a message saying what is wrong. */
export async function lookupPromo(db: Firestore, eventId: string, typed: string): Promise<Promo | string> {
  const code = normaliseCode(typed);
  if (!code) return 'Type the code first.';
  if (!CODE_RE.test(code)) return 'Codes are 3 to 20 letters, numbers or dashes.';
  try {
    const snap = await getDoc(doc(db, 'events', eventId, 'promoCodes', code));
    if (!snap.exists()) return `We do not know the code ${code}. Check the spelling.`;
    const p = toPromo(snap.id, snap.data());
    return promoProblem(p) ?? p;
  } catch {
    return 'The code could not be checked. Check your connection and try again.';
  }
}

// ---- The codes a buyer has applied, one per event, kept with the cart on this device ----
const KEY = 'msb-promo-v1';
let applied: Record<string, Promo> = load();
const listeners = new Set<() => void>();

function load(): Record<string, Promo> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, Promo> = {};
    for (const [ev, p] of Object.entries(raw as Record<string, Promo>)) {
      if (p && typeof p.code === 'string' && CODE_RE.test(p.code) && (p.kind === 'percent' || p.kind === 'amount')) out[ev] = toPromo(p.code, p as unknown as Record<string, unknown>);
    }
    return out;
  } catch {
    return {};
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(applied));
  } catch {
    /* storage blocked: the code still works for this visit */
  }
  listeners.forEach((l) => l());
}

export const promos = {
  get: () => applied,
  for: (eventId: string): Promo | null => applied[eventId] ?? null,
  set(eventId: string, p: Promo | null) {
    const next = { ...applied };
    if (p) next[eventId] = p;
    else delete next[eventId];
    applied = next;
    save();
  },
  clear() {
    applied = {};
    save();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

const none: Record<string, Promo> = {};
export function usePromos(): Record<string, Promo> {
  return useSyncExternalStore(promos.subscribe, promos.get, () => none);
}
