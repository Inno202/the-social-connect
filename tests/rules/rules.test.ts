import 'firebase/compat/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDoc, setDoc, updateDoc, writeBatch, serverTimestamp, collection, getDocs, query, where, addDoc, deleteDoc, type Firestore } from 'firebase/firestore';
import { issueLine } from '../../src/lib/checkout';
import { createTransfer, claimTransfer, cancelTransfer } from '../../src/lib/transfer';
import type { Ticket } from '../../src/lib/types';

let env: RulesTestEnvironment;
const now = Date.now();
const future = (days: number) => new Date(now + days * 864e5);
function isoSast(d: Date) {
  const s = new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 16);
  return `${s}:00+02:00`;
}

function eventDoc(over: Record<string, unknown> = {}) {
  const starts = future(10);
  return {
    title: 'Test Blow', shortTitle: 'Test', category: 'festival', startsAt: isoSast(starts), endsAt: null, gatesOpen: '12:00',
    timeTbc: false, venue: 'Robs Cricket Club', address: 'Riebeeckstad', town: 'Welkom', mapQuery: '', poster: '/posters/spring-blow-2026',
    posterColor: '#F28C1B', is18Plus: true, description: '', houseRules: [], amenities: [], refundPolicy: '', lineup: [],
    sellMode: 'site', externalUrl: '', externalSeller: '', gatePrice: 300, status: 'published',
    closesAt: Timestamp.fromDate(new Date(starts.getTime() + 12 * 3600e3)), updatedAt: Timestamp.now(),
    ...over,
  };
}
const type = (over: Record<string, unknown> = {}) => ({
  group: 'General', name: '2nd release', price: 200, seats: 1, includes: [], capacity: 100, sold: 0, order: 2, prevId: null, comingSoon: false, ...over,
});

async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    const users: [string, string, boolean?][] = [
      ['alice', 'USER'], ['bob', 'USER'], ['super', 'SUPER_ADMIN'], ['admin', 'ADMIN'], ['manager', 'EVENT_MANAGER'],
      ['finance', 'FINANCE'], ['scanner', 'TICKET_SCANNER'], ['oldadmin', 'ADMIN', false],
    ];
    for (const [uid, role, active] of users) await setDoc(doc(db, 'users', uid), { name: uid, email: `${uid}@test.msb`, role, active: active ?? true });
    await setDoc(doc(db, 'events', 'ev'), eventDoc());
    await setDoc(doc(db, 'events', 'ev', 'ticketTypes', 'r1'), type({ name: '1st release', price: 150, capacity: 2, sold: 2, order: 1 }));
    await setDoc(doc(db, 'events', 'ev', 'ticketTypes', 'r2'), type({ prevId: 'r1' }));
    await setDoc(doc(db, 'events', 'ev', 'ticketTypes', 'r3'), type({ name: '3rd release', price: 250, order: 3, prevId: 'r2' }));
    await setDoc(doc(db, 'events', 'ev', 'ticketTypes', 'soon'), type({ name: 'Soon', comingSoon: true }));
    await setDoc(doc(db, 'events', 'ev', 'ticketTypes', 'vip8'), type({ group: 'VIP tables', name: 'VIP table for 8', price: 6000, seats: 8, capacity: 5 }));
    await setDoc(doc(db, 'events', 'ev', 'ticketTypes', 'free'), type({ group: 'Free tickets', name: 'Free ticket', price: 0, capacity: 50 }));
    await setDoc(doc(db, 'events', 'ext'), eventDoc({ sellMode: 'external', externalUrl: 'https://www.computicket.com/' }));
    await setDoc(doc(db, 'events', 'ext', 'ticketTypes', 'g'), type());
    const pastStart = new Date(now - 2 * 864e5);
    await setDoc(doc(db, 'events', 'past'), eventDoc({ startsAt: isoSast(pastStart), closesAt: Timestamp.fromDate(new Date(pastStart.getTime() + 12 * 3600e3)) }));
    await setDoc(doc(db, 'events', 'past', 'ticketTypes', 'g'), type());
    await setDoc(doc(db, 'events', 'draft'), eventDoc({ status: 'draft' }));
  });
}

const as = (uid: string, token: Record<string, unknown> = {}) =>
  env.authenticatedContext(uid, { email: `${uid}@test.msb`, auth_time: Math.floor(Date.now() / 1000), ...token }).firestore() as unknown as Firestore;
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-msb-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

/** A hand-built order batch, so single fields can be forged. */
function forgedOrder(db: Firestore, uid: string, over: { order?: Record<string, unknown>; sold?: number; tickets?: number; typeName?: string; held?: number; typeId?: string; eventId?: string; ticket?: Record<string, unknown> } = {}) {
  const b = writeBatch(db);
  const orderId = 'order' + Math.random().toString(36).slice(2, 12);
  const eventId = over.eventId ?? 'ev';
  const typeId = over.typeId ?? 'r2';
  const qty = (over.order?.qty as number) ?? 1;
  const ticketCount = (over.order?.ticketCount as number) ?? qty;
  b.set(doc(db, 'orders', orderId), { uid, eventId, typeId, qty, price: 200, total: 200 * qty, ticketCount: qty, payment: 'none', createdAt: serverTimestamp(), ...over.order });
  b.update(doc(db, 'events', eventId, 'ticketTypes', typeId), { sold: over.sold ?? qty, lastOrderId: orderId });
  b.set(doc(db, 'holdings', `${uid}_${eventId}`), { uid, eventId, count: over.held ?? ticketCount, lastOrderId: orderId });
  for (let n = 0; n < (over.tickets ?? qty); n++) {
    b.set(doc(db, 'tickets', `${orderId}_${n}`), {
      uid, orderId, eventId, typeId, typeName: over.typeName ?? '2nd release', seatLabel: '', holderName: 'Alice', eventTitle: 'Test Blow',
      eventStartsAt: eventDoc().startsAt, venue: 'Robs Cricket Club, Welkom', poster: '/posters/spring-blow-2026', price: (over.order?.price as number) ?? 200,
      status: 'valid', createdAt: serverTimestamp(), ...over.ticket,
    });
  }
  return { batch: b, orderId };
}

describe('public reading', () => {
  it('anyone reads published events and ticket types', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'events', 'ev')));
    await assertSucceeds(getDoc(doc(anon(), 'events', 'ev', 'ticketTypes', 'r2')));
  });
  it('drafts are hidden from the public but visible to staff', async () => {
    await assertFails(getDoc(doc(anon(), 'events', 'draft')));
    await assertSucceeds(getDoc(doc(as('manager'), 'events', 'draft')));
  });
  it('unknown collections are closed', async () => {
    await assertFails(getDoc(doc(anon(), 'secrets', 'x')));
    await assertFails(setDoc(doc(as('super'), 'secrets', 'x'), { a: 1 }));
  });
});

describe('accounts and roles', () => {
  it('a person creates their own profile as a customer only', async () => {
    const db = as('carol');
    await assertFails(setDoc(doc(db, 'users', 'carol'), { name: 'Carol', email: 'carol@test.msb', role: 'ADMIN', active: true, createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(db, 'users', 'carol'), { name: 'Carol', email: 'carol@test.msb', role: 'USER', active: true, createdAt: serverTimestamp() }));
  });
  it('a person cannot raise their own role', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { role: 'ADMIN' }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'users', 'alice'), { name: 'Alice M' }));
  });
  it('people cannot read each other', async () => {
    await assertFails(getDoc(doc(as('alice'), 'users', 'bob')));
  });
  it('only the super admin changes roles, and only with a recent sign-in', async () => {
    await assertFails(updateDoc(doc(as('admin'), 'users', 'alice'), { role: 'TICKET_SCANNER' }));
    await assertFails(updateDoc(doc(as('super', { auth_time: Math.floor(Date.now() / 1000) - 9 * 3600 }), 'users', 'alice'), { role: 'TICKET_SCANNER' }));
    await assertSucceeds(updateDoc(doc(as('super'), 'users', 'alice'), { role: 'TICKET_SCANNER' }));
    await assertFails(updateDoc(doc(as('super'), 'users', 'super'), { role: 'USER' }));
  });
  it('super admins are seen only by super admins (29 December 2026)', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'users', 'alice')));
    await assertSucceeds(getDoc(doc(as('admin'), 'users', 'manager')));
    await assertFails(getDoc(doc(as('admin'), 'users', 'super')));
    await assertFails(getDoc(doc(as('manager'), 'users', 'super')));
    await assertFails(getDoc(doc(as('finance'), 'users', 'super')));
    await assertSucceeds(getDoc(doc(as('super'), 'users', 'super')));
    await assertSucceeds(getDoc(doc(as('super'), 'users', 'admin')));
    // An admin listing every user is refused (the list holds a super admin); listing without super admins works.
    await assertFails(getDocs(collection(as('admin'), 'users')));
    await assertSucceeds(getDocs(query(collection(as('admin'), 'users'), where('role', '!=', 'SUPER_ADMIN'))));
    await assertSucceeds(getDocs(collection(as('super'), 'users')));
  });
  it('a deactivated admin loses access at once', async () => {
    await assertFails(getDoc(doc(as('oldadmin'), 'events', 'draft')));
  });
});

describe('buying tickets', () => {
  it('a real checkout issues the order, tickets, counter and holding together', async () => {
    const db = as('alice');
    const res = await issueLine(db, 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 2 });
    expect(res.tickets).toBe(2);
    const t = await getDoc(doc(db, 'events', 'ev', 'ticketTypes', 'r2'));
    expect(t.data()?.sold).toBe(2);
  });
  it('a VIP table is ONE ticket that admits all its seats', async () => {
    const res = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'vip8', qty: 1 });
    expect(res.tickets).toBe(1);
    const t = await getDoc(doc(as('alice'), 'tickets', `${res.orderId}_0`));
    expect(t.data()?.admits).toBe(8);
    expect(t.data()?.seatLabel).toBe('');
    // The order and the holding still count the 8 people, for the per-account limit.
    const o = await getDoc(doc(as('alice'), 'orders', res.orderId));
    expect(o.data()?.ticketCount).toBe(8);
  });
  it('two tables in one order are two tickets, "Table 1 of 2" and "Table 2 of 2"', async () => {
    const res = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'vip8', qty: 2 });
    expect(res.tickets).toBe(2);
    const [a, b] = await Promise.all([0, 1].map((n) => getDoc(doc(as('alice'), 'tickets', `${res.orderId}_${n}`))));
    expect([a.data()?.seatLabel, b.data()?.seatLabel]).toEqual(['Table 1 of 2', 'Table 2 of 2']);
    expect([a.data()?.admits, b.data()?.admits]).toEqual([8, 8]);
  });
  it('a table cannot be issued one ticket per seat, as more tickets than tables, or admitting the wrong number', async () => {
    // Each case starts from a fresh database, so a refusal can only come from the one thing that case changes.
    const table = async (over: Parameters<typeof forgedOrder>[2] = {}) => {
      await env.clearFirestore();
      await seed();
      return forgedOrder(as('alice'), 'alice', { typeId: 'vip8', typeName: 'VIP table for 8', order: { price: 6000, total: 6000, ticketCount: 8, ...over.order }, ...over }).batch.commit();
    };
    await assertSucceeds(table({ ticket: { admits: 8, guests: 'Alice\nThabo' } })); // control: the right way passes
    await assertSucceeds(table({ ticket: { admits: 8 } })); // names are optional
    await assertFails(table({ tickets: 8 })); // the old way: 8 tickets that admit one each
    await assertFails(table({ tickets: 1 })); // one ticket that admits only one
    await assertFails(table({ tickets: 2, ticket: { admits: 8 } }));
    await assertFails(table({ ticket: { admits: 20 } }));
    await assertFails(table({ ticket: { admits: 8, guests: Array.from({ length: 9 }, (_, i) => `Guest ${i}`).join('\n') } }));
    await assertSucceeds(table({ ticket: { admits: 8, guests: Array.from({ length: 8 }, (_, i) => `Guest ${i}`).join('\n') } }));
    await assertFails(table({ ticket: { admits: 8, guests: 'x'.repeat(81) } }));
    await assertSucceeds(table({ ticket: { admits: 8, guests: 'x'.repeat(80) } }));
    await assertFails(table({ ticket: { admits: 8, guests: ['Alice'] } }));
    await assertFails(table({ ticket: { admits: 8, guests: 'Alice\n\nThabo' } }));
    // and a normal ticket cannot claim to admit more than one
    await env.clearFirestore();
    await seed();
    await assertFails(forgedOrder(as('alice'), 'alice', { ticket: { admits: 2 } }).batch.commit());
    await assertSucceeds(forgedOrder(as('alice'), 'alice', { ticket: { admits: 1 } }).batch.commit());
  });
  it('free tickets use the same flow', async () => {
    const res = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'free', qty: 1 });
    expect(res.tickets).toBe(1);
  });
  it('a valid hand-built order passes (control for the forged cases)', async () => {
    await assertSucceeds(forgedOrder(as('alice'), 'alice').batch.commit());
  });
  it('rejects a forged price', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { order: { price: 1, total: 1 } }).batch.commit());
  });
  it('rejects extra tickets beyond what the order covers', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { tickets: 2 }).batch.commit());
  });
  it('rejects a sold counter that does not move by the quantity', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { sold: 0 }).batch.commit());
  });
  it('rejects moving the sold counter without an order', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'events', 'ev', 'ticketTypes', 'r2'), { sold: 100, lastOrderId: 'nothing' }));
  });
  it('rejects a forged ticket type name', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { typeName: 'VIP table for 8' }).batch.commit());
  });
  it('rejects an order placed for someone else', async () => {
    await assertFails(forgedOrder(as('alice'), 'bob').batch.commit());
  });
  it('rejects a sold-out release and a release whose turn has not come', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { typeId: 'r1', order: { price: 150, total: 150 } }).batch.commit());
    await assertFails(forgedOrder(as('alice'), 'alice', { typeId: 'r3', order: { price: 250, total: 250 } }).batch.commit());
    await assertFails(forgedOrder(as('alice'), 'alice', { typeId: 'soon' }).batch.commit());
  });
  it('rejects events sold elsewhere and events that are over', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { eventId: 'ext', typeId: 'g' }).batch.commit());
    await assertFails(forgedOrder(as('alice'), 'alice', { eventId: 'past', typeId: 'g' }).batch.commit());
  });
  it('limits one account to 20 tickets per event', async () => {
    const db = as('alice');
    await issueLine(db, 'alice', 'Alice', { eventId: 'ev', typeId: 'vip8', qty: 2 });
    await issueLine(db, 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 4 });
    await expect(issueLine(db, 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 })).rejects.toThrow();
    // and the holding cannot simply be under-reported
    await assertFails(forgedOrder(db, 'alice', { held: 0 }).batch.commit());
  });
});

describe('tickets and the door', () => {
  async function buy() {
    const { orderId } = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 });
    return `${orderId}_0`;
  }
  it('people read only their own tickets; door staff read all', async () => {
    const id = await buy();
    await assertSucceeds(getDoc(doc(as('alice'), 'tickets', id)));
    await assertFails(getDoc(doc(as('bob'), 'tickets', id)));
    await assertSucceeds(getDoc(doc(as('scanner'), 'tickets', id)));
    await assertSucceeds(getDocs(query(collection(as('scanner'), 'tickets'), where('eventId', '==', 'ev'))));
    await assertFails(getDocs(query(collection(as('bob'), 'tickets'), where('eventId', '==', 'ev'))));
  });
  it('a scanner admits a ticket once', async () => {
    const id = await buy();
    const s = as('scanner');
    await assertSucceeds(updateDoc(doc(s, 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'scanner' }));
    await assertFails(updateDoc(doc(s, 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'scanner' }));
  });
  it('customers cannot scan their own tickets, and scans cannot be signed as someone else', async () => {
    const id = await buy();
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'alice' }));
    await assertFails(updateDoc(doc(as('scanner'), 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'admin' }));
    await assertFails(updateDoc(doc(as('finance'), 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'finance' }));
  });
  it('tickets for a cancelled event cannot be scanned in', async () => {
    const id = await buy();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, 'events', 'ev'), { status: 'cancelled' });
    });
    await assertFails(updateDoc(doc(as('scanner'), 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'scanner' }));
  });
  it('the owner can change the guest name on an unused ticket, and nothing else', async () => {
    const id = await buy();
    await assertSucceeds(updateDoc(doc(as('alice'), 'tickets', id), { holderName: 'Thabo M' }));
    await assertFails(updateDoc(doc(as('bob'), 'tickets', id), { holderName: 'Bob' }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { holderName: 'Thabo', typeName: 'VIP table for 8' }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { holderName: '' }));
    await assertSucceeds(updateDoc(doc(as('scanner'), 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'scanner' }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { holderName: 'Someone else' }));
  });
  it('the owner can hide a ticket from their history and show it again, even once used; nothing else, nobody else', async () => {
    const id = await buy();
    await assertSucceeds(updateDoc(doc(as('alice'), 'tickets', id), { hidden: true }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'tickets', id), { hidden: false }));
    await assertFails(updateDoc(doc(as('bob'), 'tickets', id), { hidden: true }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { hidden: 'yes' }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { hidden: true, price: 0 }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { hidden: true, status: 'valid', admitted: 0, typeName: 'VIP' }));
    await assertSucceeds(updateDoc(doc(as('scanner'), 'tickets', id), { status: 'used', usedAt: serverTimestamp(), usedBy: 'scanner' }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'tickets', id), { hidden: true }));
    // Hiding does not stop the door from seeing it as used (it cannot be reset to valid).
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { hidden: false, status: 'valid' }));
  });
  it('guest names chosen at checkout go on the table’s one ticket; the owner can change them', async () => {
    const { orderId } = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'vip8', qty: 1 }, ['Alice', ' Thabo ', '', 'Lerato']);
    const id = `${orderId}_0`;
    const t = await getDoc(doc(as('alice'), 'tickets', id));
    expect(t.data()?.guests).toBe('Alice\nThabo\nLerato');
    expect(t.data()?.holderName).toBe('Alice');
    await assertFails(getDoc(doc(as('alice'), 'tickets', `${orderId}_1`)));
    await assertSucceeds(updateDoc(doc(as('alice'), 'tickets', id), { guests: 'Alice\nThabo Mokoena\nLerato\nSipho' }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'tickets', id), { guests: '' }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { guests: Array.from({ length: 9 }, (_, i) => `G${i}`).join('\n') }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { guests: 'y'.repeat(81) }));
    await assertFails(updateDoc(doc(as('alice'), 'tickets', id), { guests: 'A', admits: 20 }));
    await assertFails(updateDoc(doc(as('bob'), 'tickets', id), { guests: 'Bob' }));
  });
  it('a table comes in all at once or a few at a time, never more than its seats, then it is used', async () => {
    const { orderId } = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'vip8', qty: 2 });
    const [one, two] = [`${orderId}_0`, `${orderId}_1`];
    const s = as('scanner');
    const scan = (id: string, data: Record<string, unknown>) => updateDoc(doc(s, 'tickets', id), { usedAt: serverTimestamp(), usedBy: 'scanner', ...data });
    // a few at a time
    await assertFails(scan(one, { admitted: 3, status: 'used' }));
    await assertFails(scan(one, { admitted: 0, status: 'valid' }));
    await assertSucceeds(scan(one, { admitted: 3, status: 'valid' }));
    await assertFails(scan(one, { admitted: 3, status: 'valid' }));
    await assertFails(scan(one, { admitted: 2, status: 'valid' }));
    await assertFails(scan(one, { admitted: 9, status: 'used' }));
    await assertFails(scan(one, { admitted: 8, status: 'valid' }));
    await assertSucceeds(scan(one, { admitted: 8, status: 'used' }));
    await assertFails(scan(one, { admitted: 8, status: 'used' }));
    // all at once (also how a scanner from before this change marks it)
    await assertSucceeds(scan(two, { status: 'used' }));
    await assertFails(scan(two, { status: 'used' }));
    // customers cannot count themselves in
    const { orderId: o2 } = await issueLine(as('bob'), 'bob', 'Bob', { eventId: 'ev', typeId: 'vip8', qty: 1 });
    await assertFails(updateDoc(doc(as('bob'), 'tickets', `${o2}_0`), { admitted: 8, status: 'used', usedAt: serverTimestamp(), usedBy: 'bob' }));
    // a normal ticket cannot be let in "in parts"
    const { orderId: o3 } = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 });
    await assertFails(scan(`${o3}_0`, { admitted: 2, status: 'used' }));
    await assertSucceeds(scan(`${o3}_0`, { admitted: 1, status: 'used' }));
  });
  it('only admins cancel tickets', async () => {
    const id = await buy();
    await assertFails(updateDoc(doc(as('scanner'), 'tickets', id), { status: 'cancelled' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'tickets', id), { status: 'cancelled' }));
  });
});

describe('staff content', () => {
  it('event staff edit events; finance and customers cannot', async () => {
    await assertSucceeds(setDoc(doc(as('manager'), 'events', 'new'), eventDoc({ updatedAt: serverTimestamp() })));
    await assertFails(setDoc(doc(as('finance'), 'events', 'new2'), eventDoc({ updatedAt: serverTimestamp() })));
    await assertFails(setDoc(doc(as('alice'), 'events', 'new3'), eventDoc({ updatedAt: serverTimestamp() })));
  });
  it('rejects unsafe links and unknown fields on events', async () => {
    await assertFails(setDoc(doc(as('manager'), 'events', 'x'), eventDoc({ updatedAt: serverTimestamp(), externalUrl: 'javascript:alert(1)' })));
    await assertFails(setDoc(doc(as('manager'), 'events', 'x'), eventDoc({ updatedAt: serverTimestamp(), poster: 'https://evil.example/x.svg' })));
    await assertFails(setDoc(doc(as('manager'), 'events', 'x'), eventDoc({ updatedAt: serverTimestamp(), isFree: true })));
  });
  it('staff cannot rewrite the sold counter of a release', async () => {
    await assertFails(updateDoc(doc(as('manager'), 'events', 'ev', 'ticketTypes', 'r2'), { sold: 50 }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'events', 'ev', 'ticketTypes', 'r2'), { price: 220 }));
  });
  it('gallery accepts only Cloudinary or built-in images', async () => {
    const ok = { src: 'https://res.cloudinary.com/msb/image/upload/v1/msb/gallery/a.jpg', alt: 'Crowd', group: 'Spring Blow', year: 2026, order: 1 };
    await assertSucceeds(setDoc(doc(as('manager'), 'gallery', 'a'), ok));
    await assertFails(setDoc(doc(as('manager'), 'gallery', 'b'), { ...ok, src: 'javascript:alert(1)' }));
    await assertSucceeds(setDoc(doc(as('manager'), 'gallery', 'p'), { ...ok, src: '/photos/festival-djs', year: 0 }));
    await assertFails(setDoc(doc(as('manager'), 'gallery', 'q'), { ...ok, src: '/photos/../x' }));
    await assertFails(setDoc(doc(as('manager'), 'gallery', 'y'), { ...ok, year: 1999 }));
    await assertFails(setDoc(doc(as('alice'), 'gallery', 'c'), ok));
  });
  it('the activity log is append-only, signed by the actor, and read by the super admin only', async () => {
    const entry = { actor: 'manager', actorName: 'manager', action: 'Edited event', target: 'ev', detail: '', at: serverTimestamp() };
    const ref = await assertSucceeds(addDoc(collection(as('manager'), 'activity'), entry));
    await assertFails(addDoc(collection(as('manager'), 'activity'), { ...entry, actor: 'super' }));
    await assertFails(addDoc(collection(as('alice'), 'activity'), { ...entry, actor: 'alice' }));
    await assertFails(getDoc(doc(as('admin'), 'activity', ref.id)));
    await assertSucceeds(getDoc(doc(as('super'), 'activity', ref.id)));
    await assertFails(deleteDoc(doc(as('super'), 'activity', ref.id)));
  });
});

describe('vendor applications', () => {
  const app = (over: Record<string, unknown> = {}) => ({
    businessName: 'Kasi Kota Kitchen', contactName: 'Thabo M', email: 'thabo@example.com', phone: '+27 82 000 0000', category: 'food',
    description: 'Kotas, chips and cold drinks from Thabong.', events: ['ev'], anyEvent: false, needsPower: true, link: '', consent: true,
    status: 'new', createdAt: serverTimestamp(), uid: null, ...over,
  });
  it('only signed-in people can apply, and only as themselves', async () => {
    await assertFails(addDoc(collection(anon(), 'vendorApplications'), app()));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app()));
    await assertSucceeds(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' })));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'bob' })));
  });
  it('rejects forged status, missing consent, unsafe links, bad email and extra fields', async () => {
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice', status: 'approved' })));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice', consent: false })));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice', link: 'javascript:alert(1)' })));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice', email: 'not-an-email' })));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice', events: [], anyEvent: false })));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice', priority: 'high' })));
  });
  it('only event staff read applications and decide on them', async () => {
    const ref = await addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' }));
    await assertFails(getDoc(doc(anon(), 'vendorApplications', ref.id)));
    await assertFails(getDoc(doc(as('bob'), 'vendorApplications', ref.id)));
    await assertFails(getDoc(doc(as('finance'), 'vendorApplications', ref.id)));
    await assertSucceeds(getDoc(doc(as('manager'), 'vendorApplications', ref.id)));
    await assertFails(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { status: 'approved', reviewedBy: 'admin', reviewedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { status: 'approved', reviewedBy: 'manager', reviewedAt: serverTimestamp(), businessName: 'X' }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { status: 'approved', reviewedBy: 'manager', reviewedAt: serverTimestamp() }));
  });
  it('a signed-in vendor sees their own applications and the response, and cannot change them', async () => {
    const mine = await addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' }));
    await addDoc(collection(as('bob'), 'vendorApplications'), app({ uid: 'bob' }));
    await assertSucceeds(getDoc(doc(as('alice'), 'vendorApplications', mine.id)));
    await assertFails(getDoc(doc(as('bob'), 'vendorApplications', mine.id)));
    const own = await assertSucceeds(getDocs(query(collection(as('alice'), 'vendorApplications'), where('uid', '==', 'alice'))));
    expect(own.size).toBe(1);
    await assertFails(getDocs(collection(as('alice'), 'vendorApplications')));
    await assertFails(getDocs(query(collection(as('alice'), 'vendorApplications'), where('uid', '==', 'bob'))));
    await assertFails(updateDoc(doc(as('alice'), 'vendorApplications', mine.id), { status: 'approved' }));
    await assertFails(updateDoc(doc(as('alice'), 'vendorApplications', mine.id), { response: 'Approved, stall 1' }));
  });
  it('staff can leave a short note for the vendor', async () => {
    const ref = await addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { status: 'approved', reviewedBy: 'manager', reviewedAt: serverTimestamp(), response: 'Stall 12, set-up from 10:00.' }));
    await assertFails(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { status: 'approved', reviewedBy: 'manager', reviewedAt: serverTimestamp(), response: 'x'.repeat(501) }));
    const snap = await getDoc(doc(as('alice'), 'vendorApplications', ref.id));
    expect(snap.data()?.response).toBe('Stall 12, set-up from 10:00.');
  });
  it('staff set a stall fee and mark it paid; vendors cannot', async () => {
    const ref = await addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' }));
    const base = { status: 'approved', reviewedBy: 'manager', reviewedAt: serverTimestamp() };
    await assertSucceeds(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { ...base, fee: 1500, feePaid: false }));
    await assertFails(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { ...base, fee: -5 }));
    await assertFails(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { ...base, fee: 'R1500' }));
    await assertFails(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { ...base, feePaid: 'yes' }));
    await assertFails(updateDoc(doc(as('alice'), 'vendorApplications', ref.id), { feePaid: true }));
    await assertFails(updateDoc(doc(as('finance'), 'vendorApplications', ref.id), { ...base, reviewedBy: 'finance', feePaid: true }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'vendorApplications', ref.id), { ...base, feePaid: true }));
  });
  it('admins open and close applications; while closed nobody can apply', async () => {
    const settings = (uid: string, over: Record<string, unknown> = {}) => ({ open: false, note: 'Back in March.', updatedBy: uid, updatedAt: serverTimestamp(), ...over });
    await assertFails(setDoc(doc(as('manager'), 'content', 'vendors'), settings('manager')));
    await assertFails(setDoc(doc(as('alice'), 'content', 'vendors'), settings('alice')));
    await assertFails(setDoc(doc(as('admin'), 'content', 'vendors'), settings('super')));
    await assertFails(setDoc(doc(as('admin'), 'content', 'vendors'), settings('admin', { note: 'x'.repeat(301) })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'vendors'), settings('admin', { open: 'no' })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'vendors'), settings('admin', { extra: 1 })));
    await assertSucceeds(setDoc(doc(as('admin'), 'content', 'vendors'), settings('admin')));
    await assertSucceeds(getDoc(doc(anon(), 'content', 'vendors')));
    await assertFails(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' })));
    await assertSucceeds(setDoc(doc(as('super'), 'content', 'vendors'), settings('super', { open: true, note: '' })));
    await assertSucceeds(addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' })));
    await assertFails(deleteDoc(doc(as('super'), 'content', 'vendors')));
  });

  it('applications follow the time period an admin sets', async () => {
    const at = (min: number) => Timestamp.fromMillis(Date.now() + min * 60_000);
    const settings = (over: Record<string, unknown>) => ({ open: true, note: '', opensAt: null, closesAt: null, updatedBy: 'admin', updatedAt: serverTimestamp(), ...over });
    const save = (over: Record<string, unknown>) => setDoc(doc(as('admin'), 'content', 'vendors'), settings(over));
    const apply = () => addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' }));
    await assertFails(save({ opensAt: 'tomorrow' }));
    await assertFails(save({ opensAt: at(60), closesAt: at(30) }));
    await assertSucceeds(save({ opensAt: at(60), closesAt: at(120) }));
    await assertFails(apply());
    await assertSucceeds(save({ opensAt: at(-60), closesAt: at(60) }));
    await assertSucceeds(apply());
    await assertSucceeds(save({ opensAt: at(-120), closesAt: at(-60) }));
    await assertFails(apply());
    await assertSucceeds(save({ opensAt: null, closesAt: at(60) }));
    await assertSucceeds(apply());
    await assertSucceeds(save({ open: false, opensAt: at(-60), closesAt: at(60) }));
    await assertFails(apply());
  });

  describe('stall photos', () => {
    const img = (over: Record<string, unknown> = {}) => ({ data: 'data:image/webp;base64,UklGRg==', w: 800, h: 600, createdAt: serverTimestamp(), ...over });
    const mine = () => addDoc(collection(as('alice'), 'vendorApplications'), app({ uid: 'alice' }));
    it('the applicant adds up to 5 photos to their new application, once each', async () => {
      const ref = await mine();
      for (const n of ['0', '1', '2', '3', '4']) await assertSucceeds(setDoc(doc(as('alice'), 'vendorApplications', ref.id, 'photos', n), img()));
      await assertFails(setDoc(doc(as('alice'), 'vendorApplications', ref.id, 'photos', '5'), img()));
      await assertFails(setDoc(doc(as('alice'), 'vendorApplications', ref.id, 'photos', 'extra'), img()));
      await assertFails(setDoc(doc(as('alice'), 'vendorApplications', ref.id, 'photos', '0'), img({ w: 400 })));
      await assertFails(deleteDoc(doc(as('alice'), 'vendorApplications', ref.id, 'photos', '0')));
    });
    it('nobody else can add photos to an application', async () => {
      const ref = await mine();
      await assertFails(setDoc(doc(as('bob'), 'vendorApplications', ref.id, 'photos', '0'), img()));
      await assertFails(setDoc(doc(as('manager'), 'vendorApplications', ref.id, 'photos', '0'), img()));
      await assertFails(setDoc(doc(anon(), 'vendorApplications', ref.id, 'photos', '0'), img()));
      await assertFails(setDoc(doc(as('alice'), 'vendorApplications', 'missing', 'photos', '0'), img()));
    });
    it('rejects anything that is not a small WebP or JPEG photo', async () => {
      const ref = await mine();
      const p = (n: string) => doc(as('alice'), 'vendorApplications', ref.id, 'photos', n);
      await assertFails(setDoc(p('0'), img({ data: 'data:image/svg+xml;base64,PHN2Zz4=' })));
      await assertFails(setDoc(p('0'), img({ data: 'https://example.com/a.jpg' })));
      await assertFails(setDoc(p('0'), img({ data: 'data:image/jpeg;base64,' + 'A'.repeat(300001) })));
      await assertFails(setDoc(p('0'), img({ w: 4000 })));
      await assertFails(setDoc(p('0'), img({ caption: 'hi' })));
      await assertSucceeds(setDoc(p('0'), img({ data: 'data:image/jpeg;base64,/9j/4AAQ' })));
    });
    it('photos cannot be added once the application is decided or older than 30 minutes', async () => {
      const decided = await mine();
      await updateDoc(doc(as('manager'), 'vendorApplications', decided.id), { status: 'declined', reviewedBy: 'manager', reviewedAt: serverTimestamp() });
      await assertFails(setDoc(doc(as('alice'), 'vendorApplications', decided.id, 'photos', '0'), img()));
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'vendorApplications', 'old'), { ...app({ uid: 'alice' }), createdAt: Timestamp.fromMillis(Date.now() - 31 * 60_000) });
      });
      await assertFails(setDoc(doc(as('alice'), 'vendorApplications', 'old', 'photos', '0'), img()));
    });
    it('only event staff and the applicant see the photos; admins delete them', async () => {
      const ref = await mine();
      await setDoc(doc(as('alice'), 'vendorApplications', ref.id, 'photos', '0'), img());
      const p = (db: Firestore) => doc(db, 'vendorApplications', ref.id, 'photos', '0');
      await assertSucceeds(getDoc(p(as('alice'))));
      await assertSucceeds(getDocs(collection(as('alice'), 'vendorApplications', ref.id, 'photos')));
      await assertSucceeds(getDoc(p(as('manager'))));
      await assertFails(getDoc(p(as('bob'))));
      await assertFails(getDoc(p(as('finance'))));
      await assertFails(getDoc(p(anon())));
      await assertFails(deleteDoc(p(as('manager'))));
      await assertSucceeds(deleteDoc(p(as('admin'))));
    });
  });
});


describe('ticket transfers', () => {
  async function aliceTicket() {
    await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 });
    let t: Ticket | null = null;
    await env.withSecurityRulesDisabled(async (ctx) => {
      const s = await getDocs(query(collection(ctx.firestore() as unknown as Firestore, 'tickets'), where('uid', '==', 'alice')));
      t = { id: s.docs[0].id, ...s.docs[0].data() } as unknown as Ticket;
    });
    return t as unknown as Ticket;
  }

  /** The claim's three writes without the app's friendly checks, so only the rules decide. */
  function rawClaim(db: Firestore, code: string, t: Ticket, uid: string) {
    const b = writeBatch(db);
    const { id: _id, ...rest } = t as Ticket & { createdAt?: unknown };
    void _id;
    b.set(doc(db, 'tickets', `${code}_0`), { ...rest, uid, holderName: uid, status: 'valid', createdAt: serverTimestamp(), transferredFrom: t.id });
    b.update(doc(db, 'tickets', t.id), { status: 'cancelled', transferredTo: code });
    b.delete(doc(db, 'transfers', code));
    return b.commit();
  }

  it('a friend claims a ticket once: new ticket for them, old one cancelled, code used up', async () => {
    const t = await aliceTicket();
    const code = await createTransfer(as('alice'), t, 'Alice');
    const newId = await assertSucceeds(claimTransfer(as('bob'), code, 'bob', 'Bob'));
    let res: Awaited<ReturnType<typeof getDoc>>[] = [];
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      res = await Promise.all([getDoc(doc(db, 'tickets', newId)), getDoc(doc(db, 'tickets', t.id)), getDoc(doc(db, 'transfers', code))]);
    });
    const [mine, old, tr] = res as unknown as { data: () => Record<string, unknown> | undefined; exists: () => boolean }[];
    expect(mine.data()?.uid).toBe('bob');
    expect(mine.data()?.holderName).toBe('Bob');
    expect(old.data()?.status).toBe('cancelled');
    expect(tr.exists()).toBe(false);
    await assertFails(rawClaim(as('super'), code, t, 'super'));
  });

  it('only the owner makes a code, only for a valid ticket, with true copies of its details', async () => {
    const t = await aliceTicket();
    await assertFails(createTransfer(as('bob'), { ...t, uid: 'bob' }, 'Bob'));
    await assertFails(setDoc(doc(as('alice'), 'transfers', 'ABCDEFGHJKLMNPQRSTUVWXYZab'), {
      ticketId: t.id, fromUid: 'alice', fromName: 'Alice', orderId: t.orderId, eventId: t.eventId, typeId: t.typeId, typeName: 'VIP table for 8',
      seatLabel: t.seatLabel, eventTitle: t.eventTitle, eventStartsAt: t.eventStartsAt, venue: t.venue, poster: t.poster, price: t.price,
      createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 864e5),
    }));
    await assertFails(setDoc(doc(as('alice'), 'transfers', 'ABCDEFGHJKLMNPQRSTUVWXYZac'), {
      ticketId: t.id, fromUid: 'alice', fromName: 'Alice', orderId: t.orderId, eventId: t.eventId, typeId: t.typeId, typeName: t.typeName,
      seatLabel: t.seatLabel, eventTitle: t.eventTitle, eventStartsAt: t.eventStartsAt, venue: t.venue, poster: t.poster, price: t.price,
      createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 30 * 864e5),
    }));
  });

  it('nobody can take a ticket without the code, or cancel someone else’s ticket', async () => {
    const t = await aliceTicket();
    await assertFails(updateDoc(doc(as('bob'), 'tickets', t.id), { status: 'cancelled', transferredTo: 'NOPENOPENOPENOPENOPENOPE' }));
    await assertFails(setDoc(doc(as('bob'), 'tickets', 'NOPENOPENOPENOPENOPENOPE_0'), { ...t, uid: 'bob', status: 'valid', createdAt: serverTimestamp(), transferredFrom: t.id }));
  });

  it('a cancelled code cannot be claimed, and an owner cannot claim their own', async () => {
    const t = await aliceTicket();
    const code = await createTransfer(as('alice'), t, 'Alice');
    await assertFails(rawClaim(as('alice'), code, t, 'alice'));
    await assertSucceeds(cancelTransfer(as('alice'), code));
    await assertFails(rawClaim(as('bob'), code, t, 'bob'));
    const fresh = await createTransfer(as('alice'), t, 'Alice');
    await assertSucceeds(rawClaim(as('bob'), fresh, t, 'bob'));
  });

  it('a table passes on whole, with its size and guest names, but not once its guests have started coming in', async () => {
    const { orderId } = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'vip8', qty: 2 }, ['Thabo', 'Lerato']);
    let t1: Ticket | null = null;
    let t2: Ticket | null = null;
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      const [a, b] = await Promise.all([getDoc(doc(db, 'tickets', `${orderId}_0`)), getDoc(doc(db, 'tickets', `${orderId}_1`))]);
      t1 = { id: a.id, ...a.data() } as unknown as Ticket;
      t2 = { id: b.id, ...b.data() } as unknown as Ticket;
    });
    const code = await createTransfer(as('alice'), t1!, 'Alice');
    const newId = await assertSucceeds(claimTransfer(as('bob'), code, 'bob', 'Bob'));
    const mine = await getDoc(doc(as('bob'), 'tickets', newId));
    expect(mine.data()?.admits).toBe(8);
    expect(mine.data()?.guests).toBe('Thabo\nLerato');
    expect(mine.data()?.seatLabel).toBe('Table 1 of 2');
    // The copy cannot be made to admit more people.
    const c2 = await createTransfer(as('alice'), t2!, 'Alice');
    await assertFails(rawClaim(as('bob'), c2, { ...t2!, admits: 20 }, 'bob'));
    // Part of the table is in: it stays with its owner.
    await assertSucceeds(updateDoc(doc(as('scanner'), 'tickets', t2!.id), { admitted: 2, status: 'valid', usedAt: serverTimestamp(), usedBy: 'scanner' }));
    await assertFails(rawClaim(as('bob'), c2, t2!, 'bob'));
    await assertFails(createTransfer(as('alice'), t2!, 'Alice'));
  });

  it('a used ticket cannot be passed on', async () => {
    const t = await aliceTicket();
    const code = await createTransfer(as('alice'), t, 'Alice');
    await env.withSecurityRulesDisabled(async (ctx) => updateDoc(doc(ctx.firestore() as unknown as Firestore, 'tickets', t.id), { status: 'used' }));
    await assertFails(rawClaim(as('bob'), code, t, 'bob'));
  });
});

describe('notify me when tickets go on sale', () => {
  const entry = (uid: string, over: Record<string, unknown> = {}) => ({ uid, eventId: 'ev', email: `${uid}@test.msb`, name: uid, createdAt: serverTimestamp(), ...over });
  it('a signed-in person adds themselves once, with their own email', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'notify', 'ev_alice'), entry('alice')));
    await assertFails(setDoc(doc(as('alice'), 'notify', 'ev_bob'), entry('bob')));
    await assertFails(setDoc(doc(as('bob'), 'notify', 'ev_bob'), entry('bob', { email: 'someone@else.com' })));
    await assertFails(setDoc(doc(anon(), 'notify', 'ev_x'), entry('x')));
    await assertFails(setDoc(doc(as('bob'), 'notify', 'draft_bob'), entry('bob', { eventId: 'draft' })));
  });
  it('only event staff read the list; people see and remove only their own entry', async () => {
    await setDoc(doc(as('alice'), 'notify', 'ev_alice'), entry('alice'));
    await assertSucceeds(getDoc(doc(as('alice'), 'notify', 'ev_alice')));
    await assertFails(getDoc(doc(as('bob'), 'notify', 'ev_alice')));
    await assertFails(getDocs(collection(as('bob'), 'notify')));
    await assertSucceeds(getDocs(collection(as('manager'), 'notify')));
    await assertFails(getDocs(collection(as('finance'), 'notify')));
    await assertFails(deleteDoc(doc(as('bob'), 'notify', 'ev_alice')));
    await assertSucceeds(deleteDoc(doc(as('alice'), 'notify', 'ev_alice')));
  });
});

describe('checkout never orders twice', () => {
  it('a retry with the same order id finds the first order and issues nothing more', async () => {
    const db = as('alice');
    const first = await issueLine(db, 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 2 }, [], 'retryorder00000000001');
    const again = await issueLine(db, 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 2 }, [], 'retryorder00000000001');
    expect(first.already).toBeFalsy();
    expect(again.already).toBe(true);
    expect(again.tickets).toBe(2);
    let sold = 0;
    await env.withSecurityRulesDisabled(async (ctx) => {
      sold = (await getDoc(doc(ctx.firestore() as unknown as Firestore, 'events', 'ev', 'ticketTypes', 'r2'))).data()?.sold;
    });
    expect(sold).toBe(2);
    // Someone else's order id is never readable.
    await assertFails(getDoc(doc(as('bob'), 'orders', 'retryorder00000000001')));
    await assertSucceeds(getDoc(doc(as('bob'), 'orders', 'neverusedorder000001')));
  });
});

describe('promo codes', () => {
  const promo = (over: Record<string, unknown> = {}) => ({ kind: 'percent', value: 20, maxUses: 3, used: 0, given: 0, active: true, typeIds: [], endsAt: null, ...over });
  const putPromo = async (code: string, over: Record<string, unknown> = {}) =>
    env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore() as unknown as Firestore, 'events', 'ev', 'promoCodes', code), promo(over)); });
  const readAs = async (path: string[]) => {
    let data: Record<string, unknown> | undefined;
    await env.withSecurityRulesDisabled(async (ctx) => { data = (await getDoc(doc(ctx.firestore() as unknown as Firestore, path.join('/')))).data(); });
    return data!;
  };
  /** A hand-built promo order, so single fields can be forged. */
  function promoOrder(code: string, over: { order?: Record<string, unknown>; used?: number; given?: number; skipCounter?: boolean } = {}) {
    const db = as('alice');
    const qty = (over.order?.qty as number) ?? 1;
    const price = (over.order?.price as number) ?? 160;
    const { batch, orderId } = forgedOrder(db, 'alice', { order: { price, total: price * qty, promo: code, fullPrice: 200, ...over.order }, ticket: { price } });
    if (!over.skipCounter) batch.update(doc(db, 'events', 'ev', 'promoCodes', code), { used: over.used ?? qty, given: over.given ?? (200 - price) * qty, lastOrderId: orderId });
    return batch;
  }

  it('checkout with a code charges the discounted price and counts the use', async () => {
    await putPromo('SUMMER20');
    const res = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 2 }, [], 'promoorder0000000001', 'SUMMER20');
    expect(res.tickets).toBe(2);
    const o = await readAs(['orders', 'promoorder0000000001']);
    expect([o.price, o.fullPrice, o.total, o.promo]).toEqual([160, 200, 320, 'SUMMER20']);
    expect((await readAs(['tickets', 'promoorder0000000001_0'])).price).toBe(160);
    const p = await readAs(['events', 'ev', 'promoCodes', 'SUMMER20']);
    expect([p.used, p.given]).toEqual([2, 80]);
  });
  it('rand-off codes never go below free, and percent codes round in the buyer’s favour', async () => {
    await putPromo('BIG', { kind: 'amount', value: 500, maxUses: 0 });
    await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 }, [], 'promoorder0000000002', 'BIG');
    expect((await readAs(['orders', 'promoorder0000000002'])).price).toBe(0);
    await putPromo('ODD', { value: 33 });
    await issueLine(as('bob'), 'bob', 'Bob', { eventId: 'ev', typeId: 'r2', qty: 1 }, [], 'promoorder0000000003', 'ODD');
    expect((await readAs(['orders', 'promoorder0000000003'])).price).toBe(134); // 200 less 66 (33% of 200)
  });
  it('a code only for some ticket types leaves the others at full price', async () => {
    await putPromo('VIPONLY', { typeIds: ['vip8'] });
    await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 }, [], 'promoorder0000000004', 'VIPONLY');
    const o = await readAs(['orders', 'promoorder0000000004']);
    expect(o.price).toBe(200);
    expect(o.promo).toBeUndefined();
    await assertFails(promoOrder('VIPONLY').commit());
  });
  it('a valid hand-built promo order passes (control for the forged cases)', async () => {
    await putPromo('SUMMER20');
    await assertSucceeds(promoOrder('SUMMER20').commit());
  });
  it('rejects a forged discount, a fake full price, a skipped or wrong use count, and unknown codes', async () => {
    await putPromo('SUMMER20');
    await assertFails(promoOrder('SUMMER20', { order: { price: 100 } }).commit());
    await assertFails(promoOrder('SUMMER20', { order: { fullPrice: 400 } }).commit());
    await assertFails(promoOrder('SUMMER20', { skipCounter: true }).commit());
    await assertFails(promoOrder('SUMMER20', { used: 0 }).commit());
    await assertFails(promoOrder('SUMMER20', { given: 0 }).commit());
    await assertFails(promoOrder('NOPE', { skipCounter: true }).commit());
    // A full-price order cannot carry a "full price" field either.
    await assertFails(forgedOrder(as('alice'), 'alice', { order: { fullPrice: 200 } }).batch.commit());
  });
  it('rejects codes that are switched off, past their end date or used up', async () => {
    await putPromo('OFF', { active: false });
    await putPromo('OLD', { endsAt: Timestamp.fromDate(new Date(now - 864e5)) });
    await putPromo('FULL', { maxUses: 2, used: 2 });
    await putPromo('ONELEFT', { maxUses: 2, used: 1 });
    await assertFails(promoOrder('OFF').commit());
    await assertFails(promoOrder('OLD').commit());
    await assertFails(promoOrder('FULL', { used: 3 }).commit());
    await assertFails(promoOrder('ONELEFT', { order: { qty: 2, ticketCount: 2 }, used: 3 }).commit());
    await assertSucceeds(promoOrder('ONELEFT', { used: 2 }).commit());
    await expect(issueLine(as('bob'), 'bob', 'Bob', { eventId: 'ev', typeId: 'r2', qty: 1 }, [], 'promoorder0000000005', 'ONELEFT')).rejects.toThrow(/used up/);
  });
  it('anyone can check a code they know; only staff list them', async () => {
    await putPromo('SUMMER20');
    await assertSucceeds(getDoc(doc(anon(), 'events', 'ev', 'promoCodes', 'SUMMER20')));
    await assertFails(getDocs(collection(as('alice'), 'events', 'ev', 'promoCodes')));
    await assertFails(getDocs(collection(anon(), 'events', 'ev', 'promoCodes')));
    await assertSucceeds(getDocs(collection(as('manager'), 'events', 'ev', 'promoCodes')));
    await assertSucceeds(getDocs(collection(as('finance'), 'events', 'ev', 'promoCodes')));
  });
  it('event staff create, edit and switch off codes; nobody fakes the counters', async () => {
    const ref = (db: Firestore, code = 'NEW10') => doc(db, 'events', 'ev', 'promoCodes', code);
    await assertSucceeds(setDoc(ref(as('manager')), promo()));
    await assertFails(setDoc(ref(as('finance'), 'FIN'), promo()));
    await assertFails(setDoc(ref(as('alice'), 'MINE'), promo()));
    await assertFails(setDoc(ref(as('manager'), 'lower'), promo()));
    await assertFails(setDoc(ref(as('manager'), 'USED'), promo({ used: 5 })));
    await assertFails(setDoc(ref(as('manager'), 'HUGE'), promo({ value: 150 })));
    await assertFails(setDoc(ref(as('manager'), 'EXTRA'), promo({ note: 'x' })));
    await assertSucceeds(updateDoc(ref(as('manager')), { active: false, value: 30 }));
    await assertFails(updateDoc(ref(as('manager')), { used: 0, given: 0, maxUses: 3, used2: 1 }));
    await assertFails(updateDoc(ref(as('alice')), { active: true }));
    await assertFails(updateDoc(ref(as('alice')), { used: 0, lastOrderId: 'nothing' }));
    await assertSucceeds(deleteDoc(ref(as('manager'))));
    await putPromo('SPENT', { used: 1, given: 40 });
    await assertFails(updateDoc(ref(as('manager'), 'SPENT'), { used: 0 }));
    await assertFails(deleteDoc(ref(as('manager'), 'SPENT')));
  });
});

describe('site content', () => {
  const content = (uid: string, over: Record<string, unknown> = {}) => ({
    notice: { on: true, text: 'Summer Blow tickets on sale', link: '/events/summer-blow-2026', linkLabel: 'Get tickets' },
    contact: { email: 'info@msb.co.za', phone: '+27 82 000 0000', whatsapp: '', address: 'Welkom', hours: '' },
    socials: { facebook: 'https://www.facebook.com/MatjhabengSummerBlow', instagram: '', tiktok: '', x: '', youtube: '' },
    company: { legalName: 'MSB Events (Pty) Ltd', regNo: '', address: '', infoOfficer: '', infoOfficerEmail: '', refundPolicy: '', retention: '' },
    about: [{ heading: 'From Matjhabeng', body: 'Text' }], partners: [{ name: 'Gold FM', url: '' }], heroSlides: [],
    updatedAt: serverTimestamp(), updatedBy: uid, ...over,
  });
  it('anyone reads it; super admins and admins save it; nobody else', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'content', 'site'), content('admin')));
    await assertSucceeds(getDoc(doc(anon(), 'content', 'site')));
    await assertFails(setDoc(doc(as('manager'), 'content', 'site'), content('manager')));
    await assertFails(setDoc(doc(as('alice'), 'content', 'site'), content('alice')));
    await assertFails(setDoc(doc(as('admin'), 'content', 'other'), content('admin')));
    await assertFails(setDoc(doc(as('admin'), 'content', 'site'), content('bob')));
  });
  it('rejects unsafe links, bad emails, extra fields and oversized lists', async () => {
    await assertFails(setDoc(doc(as('admin'), 'content', 'site'), content('admin', { notice: { on: true, text: 'x', link: 'javascript:alert(1)', linkLabel: 'x' } })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'site'), content('admin', { socials: { facebook: 'http://insecure.example', instagram: '', tiktok: '', x: '', youtube: '' } })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'site'), content('admin', { contact: { email: 'nope', phone: '', whatsapp: '', address: '', hours: '' } })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'site'), content('admin', { script: '<b>' })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'site'), content('admin', { partners: Array.from({ length: 25 }, (_, i) => ({ name: `P${i}`, url: '' })) })));
  });
  it('saves a yearly MSB calendar of event ids and a poster; refuses bad years, posters, extra fields and too many years', async () => {
    const cal = (over: Record<string, unknown> = {}) => ({ year: 2027, events: ['summer-blow-2027', 'fun-walk-2027'], poster: '/posters/calendar-2026', ...over });
    const save = (calendars: unknown) => setDoc(doc(as('admin'), 'content', 'site'), content('admin', { calendars }));
    await assertSucceeds(save([cal(), cal({ year: 2026, events: [], poster: 'media/abcdefghijklmnopqrst' })]));
    await assertSucceeds(save([cal({ poster: '' })]));
    await assertSucceeds(save([]));
    await assertFails(save([cal({ year: 1999 })]));
    await assertFails(save([cal({ year: '2027' })]));
    await assertFails(save([cal({ poster: 'https://evil.example/x.jpg' })]));
    await assertFails(save([cal({ events: Array.from({ length: 25 }, (_, i) => `e${i}`) })]));
    await assertFails(save([cal({ note: 'x' })]));
    await assertFails(save([cal(), cal(), cal(), cal()]));
    await assertFails(save({ year: 2027 }));
    await assertFails(setDoc(doc(as('manager'), 'content', 'site'), content('manager', { calendars: [cal()] })));
  });
  it('saves the featured event band; refuses bad pictures, long text and extra fields (29 December 2026)', async () => {
    const f = (over: Record<string, unknown> = {}) => ({ eventId: '', eventText: '', heading: 'Matjhabeng Summer Blow', text: 'New dates are announced here first.', image: '/posters/summer-blow-2026', ...over });
    const save = (feature: unknown) => setDoc(doc(as('admin'), 'content', 'site'), content('admin', { feature }));
    await assertSucceeds(save(f()));
    await assertSucceeds(save(f({ eventId: 'summer-blow-2027', eventText: 'Tickets on sale now.', image: 'media/abcdefghijklmnopqrst' })));
    await assertFails(save(f({ image: 'https://evil.example/x.jpg' })));
    await assertFails(save(f({ heading: 'x'.repeat(61) })));
    await assertFails(save(f({ text: 'x'.repeat(301) })));
    await assertFails(save(f({ link: '/x' })));
    await assertFails(save('Summer Blow'));
    await assertFails(setDoc(doc(as('manager'), 'content', 'site'), content('manager', { feature: f() })));
  });
});

describe('deleting events (29 December 2026)', () => {
  it('event staff delete an event with no sales together with its ticket types; others cannot', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(db, 'events', 'oops'), eventDoc());
      await setDoc(doc(db, 'events', 'oops', 'ticketTypes', 'g'), type({ name: 'General', sold: 0 }));
    });
    const del = (db: Firestore) => { const b = writeBatch(db); b.delete(doc(db, 'events', 'oops', 'ticketTypes', 'g')); b.delete(doc(db, 'events', 'oops')); return b.commit(); };
    await assertFails(del(as('finance')));
    await assertFails(del(as('scanner')));
    await assertFails(del(as('alice')));
    await assertSucceeds(del(as('manager')));
  });
  it('a ticket type that has sold cannot be deleted, so an event with sales stays', async () => {
    const db = as('admin');
    const b = writeBatch(db);
    b.delete(doc(db, 'events', 'ev', 'ticketTypes', 'r1'));
    b.delete(doc(db, 'events', 'ev'));
    await assertFails(b.commit());
  });
});

describe('photos stored in the database', () => {
  const photo = (uid: string, over: Record<string, unknown> = {}) => ({ data: 'data:image/webp;base64,UklGRhYAAABXRUJQVlA4', w: 10, h: 10, folder: 'gallery', createdBy: uid, createdAt: serverTimestamp(), ...over });
  it('event staff add them, anyone reads them, customers cannot add them', async () => {
    const ref = await assertSucceeds(addDoc(collection(as('manager'), 'media'), photo('manager')));
    await assertSucceeds(getDoc(doc(anon(), 'media', ref.id)));
    await assertFails(addDoc(collection(as('alice'), 'media'), photo('alice')));
    await assertFails(addDoc(collection(anon(), 'media'), photo('')));
    await assertFails(updateDoc(doc(as('manager'), 'media', ref.id), { w: 20 }));
    await assertSucceeds(deleteDoc(doc(as('manager'), 'media', ref.id)));
  });
  it('only images, within the size limit, in a known folder', async () => {
    await assertFails(addDoc(collection(as('manager'), 'media'), photo('manager', { data: 'data:text/html;base64,PHNjcmlwdD4=' })));
    await assertFails(addDoc(collection(as('manager'), 'media'), photo('manager', { data: 'data:image/webp;base64,' + 'A'.repeat(950001) })));
    await assertFails(addDoc(collection(as('manager'), 'media'), photo('manager', { folder: 'secret' })));
    await assertFails(addDoc(collection(as('manager'), 'media'), photo('admin')));
  });
  it('a stored photo can be used in the gallery', async () => {
    await assertSucceeds(setDoc(doc(as('manager'), 'gallery', 'm1'), { src: 'media/abcdefghijklmnopqrst', alt: 'Crowd', group: 'Spring Blow', year: 2026, order: 1 }));
    await assertFails(setDoc(doc(as('manager'), 'gallery', 'm2'), { src: 'media/../../x', alt: 'Crowd', group: 'Spring Blow', year: 2026, order: 1 }));
  });
});

describe('contact messages', () => {
  const msg = (over: Record<string, unknown> = {}) => ({ name: 'Thabo', email: 'thabo@example.com', phone: '', subject: 'tickets', message: 'When do Summer Blow tickets open?', handled: false, createdAt: serverTimestamp(), uid: null, ...over });
  it('anyone sends one; forged or oversized messages are refused', async () => {
    await assertSucceeds(addDoc(collection(anon(), 'messages'), msg()));
    await assertSucceeds(addDoc(collection(as('alice'), 'messages'), msg({ uid: 'alice' })));
    await assertFails(addDoc(collection(as('alice'), 'messages'), msg({ uid: 'bob' })));
    await assertFails(addDoc(collection(anon(), 'messages'), msg({ handled: true })));
    await assertFails(addDoc(collection(anon(), 'messages'), msg({ subject: 'spam' })));
    await assertFails(addDoc(collection(anon(), 'messages'), msg({ email: 'nope' })));
    await assertFails(addDoc(collection(anon(), 'messages'), msg({ message: 'x'.repeat(3001) })));
    await assertFails(addDoc(collection(anon(), 'messages'), msg({ link: 'https://spam.example' })));
  });
  it('event staff read and handle them; customers cannot read; only admins delete', async () => {
    const ref = await addDoc(collection(anon(), 'messages'), msg());
    await assertFails(getDoc(doc(as('alice'), 'messages', ref.id)));
    await assertFails(getDocs(collection(as('finance'), 'messages')));
    await assertSucceeds(getDocs(collection(as('manager'), 'messages')));
    await assertSucceeds(updateDoc(doc(as('manager'), 'messages', ref.id), { handled: true, handledBy: 'manager', handledAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('manager'), 'messages', ref.id), { message: 'changed', handled: true, handledBy: 'manager', handledAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as('manager'), 'messages', ref.id)));
    await assertSucceeds(deleteDoc(doc(as('admin'), 'messages', ref.id)));
  });
});

describe('news', () => {
  const post = (uid: string, over: Record<string, unknown> = {}) => ({
    title: 'Summer Blow line-up', summary: 'The line-up is out.', body: 'Here it is.', cover: '', coverAlt: '', eventId: '',
    status: 'draft', publishedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, ...over,
  });
  it('event staff write drafts and publish; the public sees only published posts', async () => {
    await assertSucceeds(setDoc(doc(as('manager'), 'news', 'line-up-ab12'), post('manager')));
    await assertFails(getDoc(doc(anon(), 'news', 'line-up-ab12')));
    await assertSucceeds(getDoc(doc(as('manager'), 'news', 'line-up-ab12')));
    await assertSucceeds(setDoc(doc(as('manager'), 'news', 'tickets-cd34'), post('manager', { status: 'published', publishedAt: serverTimestamp() })));
    await assertSucceeds(getDoc(doc(anon(), 'news', 'tickets-cd34')));
    await assertSucceeds(getDocs(query(collection(anon(), 'news'), where('status', '==', 'published'))));
    await assertFails(getDocs(collection(anon(), 'news')));
  });
  it('customers cannot post; bad addresses, unsafe photos and published posts without a date are refused', async () => {
    await assertFails(setDoc(doc(as('alice'), 'news', 'mine-ab12'), post('alice')));
    await assertFails(setDoc(doc(as('manager'), 'news', 'Bad ID!'), post('manager')));
    await assertFails(setDoc(doc(as('manager'), 'news', 'cover-ab12'), post('manager', { cover: 'https://evil.example/x.jpg' })));
    await assertFails(setDoc(doc(as('manager'), 'news', 'nodate-ab12'), post('manager', { status: 'published', publishedAt: null })));
    await assertFails(setDoc(doc(as('manager'), 'news', 'html-ab12'), post('manager', { html: '<script>' })));
  });
});

describe('site error log', () => {
  const entry = (uid: string, over: Record<string, unknown> = {}) => ({ at: serverTimestamp(), kind: 'page', code: 'TypeError', message: 'x is undefined', page: '/events', browser: 'Chrome on Android', release: 'abc1234', uid, ...over });
  it('anyone reports; only super admins read; nobody edits or deletes', async () => {
    const ref = await assertSucceeds(addDoc(collection(anon(), 'error_log'), entry('')));
    await assertSucceeds(addDoc(collection(as('alice'), 'error_log'), entry('alice')));
    await assertFails(addDoc(collection(as('alice'), 'error_log'), entry('bob')));
    await assertFails(addDoc(collection(anon(), 'error_log'), entry('', { kind: 'other' })));
    await assertFails(addDoc(collection(anon(), 'error_log'), entry('', { message: 'x'.repeat(301) })));
    await assertFails(getDoc(doc(as('admin'), 'error_log', ref.id)));
    await assertSucceeds(getDoc(doc(as('super'), 'error_log', ref.id)));
    await assertFails(updateDoc(doc(as('super'), 'error_log', ref.id), { message: 'hidden' }));
    await assertFails(deleteDoc(doc(as('super'), 'error_log', ref.id)));
  });
});

describe('waiting lists', () => {
  it('a waiting-list entry is a notify entry with kind "waitlist"; other kinds are refused', async () => {
    const base = { uid: 'alice', eventId: 'ev', email: 'alice@test.msb', name: 'alice', createdAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(as('alice'), 'notify', 'ev_alice'), { ...base, kind: 'waitlist' }));
    await assertFails(setDoc(doc(as('bob'), 'notify', 'ev_bob'), { ...base, uid: 'bob', email: 'bob@test.msb', kind: 'vip' }));
  });
});

describe('most per order and timed specials (23 December 2026)', () => {
  const setType = async (over: Record<string, unknown>) =>
    env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore() as unknown as Firestore, 'events', 'ev', 'ticketTypes', 'r2'), over); });
  const readOrder = async (id: string) => {
    let data: Record<string, unknown> | undefined;
    await env.withSecurityRulesDisabled(async (ctx) => { data = (await getDoc(doc(ctx.firestore() as unknown as Firestore, 'orders', id))).data(); });
    return data!;
  };

  it('a ticket type limited to 4 per order refuses 5, in checkout and in a hand-built order', async () => {
    await setType({ maxPerOrder: 4 });
    await expect(issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 5 }, [], 'limitorder0000000001')).rejects.toThrow(/up to 4 per order/);
    await assertFails(forgedOrder(as('alice'), 'alice', { order: { qty: 5 } }).batch.commit());
    await assertSucceeds(forgedOrder(as('alice'), 'alice', { order: { qty: 4 } }).batch.commit());
  });
  it('a limit of 20 allows 20 in one order but not 21', async () => {
    await setType({ maxPerOrder: 20 });
    await assertSucceeds(forgedOrder(as('alice'), 'alice', { order: { qty: 20 } }).batch.commit());
    await assertFails(forgedOrder(as('bob'), 'bob', { order: { qty: 21 } }).batch.commit());
  });
  it('without a limit the usual 10 applies', async () => {
    await assertFails(forgedOrder(as('alice'), 'alice', { order: { qty: 11 } }).batch.commit());
    await assertSucceeds(forgedOrder(as('bob'), 'bob', { order: { qty: 10 } }).batch.commit());
  });
  it('while a special runs, orders are charged the special price and the normal price is refused', async () => {
    await setType({ specialPrice: 150, specialEndsAt: Timestamp.fromDate(future(1)) });
    const res = await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 2 }, [], 'specialorder00000001');
    expect(res.tickets).toBe(2);
    const o = await readOrder('specialorder00000001');
    expect([o.price, o.total]).toEqual([150, 300]);
    await assertFails(forgedOrder(as('bob'), 'bob', { order: { price: 200, total: 200 } }).batch.commit());
    await assertFails(forgedOrder(as('bob'), 'bob', { order: { price: 100, total: 100 }, ticket: { price: 100 } }).batch.commit());
  });
  it('once the special has ended the normal price is back, and the special price is refused', async () => {
    await setType({ specialPrice: 150, specialEndsAt: Timestamp.fromDate(new Date(now - 60_000)) });
    await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 }, [], 'specialorder00000002');
    expect((await readOrder('specialorder00000002')).price).toBe(200);
    await assertFails(forgedOrder(as('bob'), 'bob', { order: { price: 150, total: 150 }, ticket: { price: 150 } }).batch.commit());
  });
  it('a promo code comes off the special price', async () => {
    await setType({ specialPrice: 150, specialEndsAt: Timestamp.fromDate(future(1)) });
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'events', 'ev', 'promoCodes', 'TEN'), { kind: 'percent', value: 10, maxUses: 0, used: 0, given: 0, active: true, typeIds: [], endsAt: null });
    });
    await issueLine(as('alice'), 'alice', 'Alice', { eventId: 'ev', typeId: 'r2', qty: 1 }, [], 'specialorder00000003', 'TEN');
    const o = await readOrder('specialorder00000003');
    expect([o.fullPrice, o.price]).toEqual([150, 135]);
  });
  it('staff set a limit and a special; a special must be lower than the price and have an end; limits stay 1 to 20', async () => {
    const ref = doc(as('manager'), 'events', 'ev', 'ticketTypes', 'r3');
    const base = type({ name: '3rd release', price: 250, order: 3, prevId: 'r2' });
    await assertSucceeds(setDoc(ref, { ...base, maxPerOrder: 4, specialPrice: 199, specialEndsAt: Timestamp.fromDate(future(2)) }));
    await assertSucceeds(setDoc(ref, { ...base, specialPrice: null, specialEndsAt: null }));
    await assertFails(setDoc(ref, { ...base, specialPrice: 300, specialEndsAt: Timestamp.fromDate(future(2)) }));
    await assertFails(setDoc(ref, { ...base, specialPrice: 199 }));
    await assertFails(setDoc(ref, { ...base, specialPrice: 199, specialEndsAt: 'tomorrow' }));
    await assertSucceeds(setDoc(ref, { ...base, maxPerOrder: 20 }));
    await assertFails(setDoc(ref, { ...base, maxPerOrder: 21 }));
    await assertFails(setDoc(ref, { ...base, maxPerOrder: -1 }));
    await assertFails(setDoc(doc(as('alice'), 'events', 'ev', 'ticketTypes', 'r3'), { ...base, specialPrice: 1, specialEndsAt: Timestamp.fromDate(future(2)) }));
  });
});

describe('home gallery', () => {
  const pick = (uid: string, over: Record<string, unknown> = {}) => ({ mode: 'chosen', ids: ['a', 'b', 'c', 'd'], updatedBy: uid, updatedAt: serverTimestamp(), ...over });
  it('admins choose up to 4 photos or the latest uploads; everyone can read it', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'content', 'homeGallery'), pick('admin')));
    await assertSucceeds(setDoc(doc(as('super'), 'content', 'homeGallery'), pick('super', { mode: 'recent', ids: [] })));
    await assertSucceeds(getDoc(doc(anon(), 'content', 'homeGallery')));
    await assertFails(setDoc(doc(as('manager'), 'content', 'homeGallery'), pick('manager')));
    await assertFails(setDoc(doc(as('alice'), 'content', 'homeGallery'), pick('alice')));
    await assertFails(setDoc(doc(as('admin'), 'content', 'homeGallery'), pick('admin', { ids: ['a', 'b', 'c', 'd', 'e'] })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'homeGallery'), pick('admin', { ids: [1, 2] })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'homeGallery'), pick('admin', { mode: 'random' })));
    await assertFails(setDoc(doc(as('admin'), 'content', 'homeGallery'), pick('super')));
    await assertFails(deleteDoc(doc(as('super'), 'content', 'homeGallery')));
  });
  it('gallery photos record when they were uploaded, and that time never changes', async () => {
    const photo = { src: '/photos/festival-djs', alt: 'A photo', group: 'Summer Blow', year: 2026, order: 0 };
    await assertSucceeds(setDoc(doc(as('manager'), 'gallery', 'old'), photo));
    await assertSucceeds(setDoc(doc(as('manager'), 'gallery', 'new'), { ...photo, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('manager'), 'gallery', 'forged'), { ...photo, createdAt: Timestamp.fromMillis(Date.now() + 86_400_000) }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'gallery', 'new'), { order: 5 }));
    await assertFails(updateDoc(doc(as('manager'), 'gallery', 'new'), { createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('manager'), 'gallery', 'old'), { createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'gallery', 'old'), { alt: 'Still no upload time' }));
  });
});
