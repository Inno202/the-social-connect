import { Timestamp, collection, deleteField, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, deleteDoc, where, writeBatch } from 'firebase/firestore';
import { BUILT_IN_EVENTS, STATIC_GALLERY } from '../../lib/data';
import { db } from '../../lib/firebase';
import { closesAt } from '../../lib/eventState';
import type { MsbEvent, TicketType } from '../../lib/types';
import { logActivity } from '../../lib/activity';
import { toPromo, type Promo } from '../../lib/promo';

export function eventPayload(e: MsbEvent) {
  return {
    title: e.title.trim(),
    shortTitle: e.shortTitle.trim(),
    category: e.category,
    startsAt: e.startsAt,
    endsAt: e.endsAt || null,
    gatesOpen: e.gatesOpen || null,
    timeTbc: e.timeTbc,
    venue: e.venue.trim(),
    address: e.address.trim(),
    town: e.town.trim(),
    mapQuery: e.mapQuery.trim(),
    poster: e.poster.trim(),
    // No longer chosen in the editor; kept so events stay valid under the database rules.
    posterColor: /^#[0-9A-Fa-f]{6}$/.test(e.posterColor || '') ? e.posterColor : '#0B0B0C',
    is18Plus: e.is18Plus,
    description: e.description.trim(),
    houseRules: e.houseRules.filter(Boolean),
    amenities: e.amenities.filter(Boolean),
    refundPolicy: e.refundPolicy.trim(),
    lineup: e.lineup.filter((l) => l.name.trim()).map((l) => ({ name: l.name.trim(), ...(l.group ? { group: l.group } : {}), ...(l.photo ? { photo: l.photo } : {}) })),
    sellMode: e.sellMode,
    externalUrl: e.sellMode === 'external' ? e.externalUrl.trim() : '',
    externalSeller: e.sellMode === 'external' ? e.externalSeller.trim() : '',
    gatePrice: e.gatePrice,
    status: e.status,
    closesAt: Timestamp.fromMillis(closesAt(e)),
    updatedAt: serverTimestamp(),
  };
}

/** `update`: unset options are deleted rather than written as empty, so a ticket without a limit or special saves
 *  under the database rules from before 23 December 2026 too (rules and site can go live in either order). */
function typePayload(t: TicketType, update = false) {
  const limit = Math.max(0, Math.min(20, Math.round(t.maxPerOrder || 0)));
  const special = t.specialPrice != null && Boolean(t.specialEndsAt) && t.specialPrice < t.price;
  const unset = update ? { maxPerOrder: deleteField(), specialPrice: deleteField(), specialEndsAt: deleteField() } : {};
  return {
    group: t.group.trim(),
    name: t.name.trim(),
    price: Math.round(t.price),
    seats: Math.round(t.seats),
    includes: t.includes.filter(Boolean),
    capacity: Math.round(t.capacity),
    order: Math.round(t.order),
    prevId: t.prevId || null,
    comingSoon: t.comingSoon,
    ...unset,
    ...(limit > 0 ? { maxPerOrder: limit } : {}),
    // A special needs both a lower price and an end time; otherwise it is cleared.
    ...(special ? { specialPrice: Math.round(t.specialPrice as number), specialEndsAt: Timestamp.fromDate(new Date(t.specialEndsAt as string)) } : {}),
  };
}

/** Saves the event, then its ticket types. Sold counters are never written by staff. */
export async function saveEvent(e: MsbEvent, types: TicketType[], existingTypeIds: string[], isNew: boolean) {
  if (!db) throw new Error('Not connected');
  await setDoc(doc(db, 'events', e.id), eventPayload(e));
  for (const t of types) {
    const ref = doc(db, 'events', e.id, 'ticketTypes', t.id);
    if (existingTypeIds.includes(t.id)) await updateDoc(ref, typePayload(t, true));
    else await setDoc(ref, { ...typePayload(t), sold: 0 });
  }
  for (const id of existingTypeIds.filter((id) => !types.some((t) => t.id === id))) {
    await deleteDoc(doc(db, 'events', e.id, 'ticketTypes', id));
  }
  await logActivity(isNew ? 'Created event' : 'Edited event', e.title, e.id);
}

/** The event's promo codes (staff only: the rules refuse anyone else a list). */
export async function loadPromos(eventId: string): Promise<Promo[]> {
  if (!db) return [];
  const snap = await getDocs(collection(db, 'events', eventId, 'promoCodes'));
  return snap.docs.map((d) => toPromo(d.id, d.data())).sort((a, b) => a.code.localeCompare(b.code));
}

/** Only the fields staff may set. "used" and "given" are left alone: buyers' orders move them. */
function promoPayload(p: Promo) {
  return {
    kind: p.kind,
    value: Math.round(p.value),
    maxUses: Math.round(p.maxUses),
    active: p.active,
    typeIds: p.typeIds,
    endsAt: p.endsAt ? Timestamp.fromDate(new Date(p.endsAt)) : null,
  };
}

/**
 * Saves the promo codes edited with the event: new codes are created with no uses, changed ones are updated (never
 * their counters), and removed ones are deleted (the rules only allow that for a code nobody used).
 */
export async function savePromos(eventId: string, promos: Promo[], saved: Promo[]) {
  if (!db) throw new Error('Not connected');
  const same = (a: Promo, b: Promo) => JSON.stringify(promoPayload(a)) === JSON.stringify(promoPayload(b));
  let changed = 0;
  for (const p of promos) {
    const ref = doc(db, 'events', eventId, 'promoCodes', p.code);
    const before = saved.find((s) => s.code === p.code);
    if (!before) await setDoc(ref, { ...promoPayload(p), used: 0, given: 0 });
    else if (!same(p, before)) await updateDoc(ref, promoPayload(p));
    else continue;
    changed++;
  }
  for (const s of saved.filter((s) => !promos.some((p) => p.code === s.code))) {
    await deleteDoc(doc(db, 'events', eventId, 'promoCodes', s.code));
    changed++;
  }
  if (changed) await logActivity('Changed promo codes', eventId, promos.map((p) => p.code).join(', ') || 'none');
}

export async function duplicateEvent(e: MsbEvent): Promise<string> {
  if (!db) throw new Error('Not connected');
  const id = `${e.id.replace(/-copy-[a-z0-9]+$/, '')}-copy-${Math.random().toString(36).slice(2, 6)}`;
  const copy: MsbEvent = { ...e, id, title: `${e.title} (copy)`.slice(0, 140), status: 'draft' };
  const types = (await getDocs(collection(db, 'events', e.id, 'ticketTypes'))).docs;
  await setDoc(doc(db, 'events', id), eventPayload(copy));
  const b = writeBatch(db);
  types.forEach((d) => {
    const x = d.data();
    b.set(doc(db!, 'events', id, 'ticketTypes', d.id), {
      group: x.group, name: x.name, price: x.price, seats: x.seats, includes: x.includes ?? [], capacity: x.capacity,
      order: x.order, prevId: x.prevId ?? null, comingSoon: Boolean(x.comingSoon), sold: 0,
      ...(x.maxPerOrder ? { maxPerOrder: x.maxPerOrder } : {}),
      ...(x.specialPrice != null && x.specialEndsAt ? { specialPrice: x.specialPrice, specialEndsAt: x.specialEndsAt } : {}),
    });
  });
  await b.commit();
  await logActivity('Duplicated event', e.title, id);
  return id;
}

export async function setEventStatus(e: MsbEvent, status: MsbEvent['status']) {
  if (!db) return;
  await setDoc(doc(db, 'events', e.id), eventPayload({ ...e, status }));
  await logActivity(status === 'cancelled' ? 'Cancelled event' : 'Changed event status', e.title, `${e.id}: ${status}`);
}

/**
 * Deletes an event with its ticket types and promo codes, for an event made by mistake or no longer needed. Refused
 * (returns 'has-tickets') once any ticket was sold or given out or a promo code was used: those tickets still need
 * the event to be scanned in, so such an event is cancelled instead. The database rules refuse to delete a ticket
 * type that has sold, or a used code, as well.
 */
export async function deleteEvent(e: MsbEvent): Promise<'deleted' | 'has-tickets'> {
  if (!db) throw new Error('No database');
  const [types, promos, tickets] = await Promise.all([
    getDocs(collection(db, 'events', e.id, 'ticketTypes')),
    getDocs(collection(db, 'events', e.id, 'promoCodes')),
    getDocs(query(collection(db, 'tickets'), where('eventId', '==', e.id), limit(1))),
  ]);
  if (!tickets.empty || types.docs.some((d) => (d.data().sold ?? 0) > 0) || promos.docs.some((d) => (d.data().used ?? 0) > 0)) return 'has-tickets';
  const batch = writeBatch(db);
  types.docs.forEach((d) => batch.delete(d.ref));
  promos.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'events', e.id));
  await batch.commit();
  await logActivity('Deleted event', e.title, e.id);
  return 'deleted';
}

export function slugify(s: string) {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'event';
}

/**
 * Copies the built-in MSB content (events, ticket types, gallery) into an empty live database.
 * Runs as the signed-in staff member, so the database rules check every write. Existing items are skipped.
 */
export async function importBuiltIn(): Promise<{ events: number; photos: number }> {
  if (!db) throw new Error('Not connected');
  let events = 0;
  let photos = 0;
  for (const e of BUILT_IN_EVENTS) {
    if ((await getDoc(doc(db, 'events', e.id))).exists()) continue;
    await setDoc(doc(db, 'events', e.id), eventPayload({ ...e, endsAt: e.endsAt ?? null }));
    for (const t of e.ticketTypes ?? []) {
      await setDoc(doc(db, 'events', e.id, 'ticketTypes', t.id), { ...typePayload(t), sold: 0 });
    }
    events++;
  }
  for (const g of STATIC_GALLERY) {
    if ((await getDoc(doc(db, 'gallery', g.id))).exists()) continue;
    await setDoc(doc(db, 'gallery', g.id), { src: g.src, alt: g.alt, group: g.group, year: g.year, order: g.order });
    photos++;
  }
  await logActivity('Loaded built-in content', `${events} events`, `${photos} gallery photos`);
  return { events, photos };
}
