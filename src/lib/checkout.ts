import { doc, collection, getDoc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { toEvent, toType } from './data';
import { releaseState, isPast } from './eventState';
import { packGuests } from './ticket';
import type { CartLine } from './types';

/** People one account can get tickets for, per event (a VIP table counts each seat). */
export const MAX_TICKETS_PER_EVENT = 20;

export class CheckoutError extends Error {}

/** A fresh order id, made once per cart line BEFORE any retry, so a retry after an unclear failure (the order went
 *  through but the answer was lost) finds the same order instead of issuing a second one. */
export const newOrderId = (db: Firestore) => doc(collection(db, 'orders')).id;

/**
 * Issues tickets for one cart line in one transaction: the order, its tickets, the release's sold counter and the
 * buyer's per-event holding move together, so counts can never drift. A VIP table is ONE ticket that lets the whole
 * table in ("admits": its seats), with the guest names on it if any were given.
 * No money is taken: there is no payment provider connected yet. Firestore rules check every value.
 */
export async function issueLine(
  db: Firestore, uid: string, holderName: string, line: CartLine, guestNames: string[] = [], orderId: string = newOrderId(db),
): Promise<{ orderId: string; tickets: number; already?: boolean }> {
  let seats = 1;
  try {
    return await issueOnce(db, uid, holderName, line, guestNames, orderId, 'table', (n) => { seats = n; });
  } catch (e) {
    // Database rules from before 22 December 2026 accept a table only as one ticket per seat. Until the new rules are
    // published, a table is issued that way, so table sales never stop whichever goes live first.
    if (seats > 1 && (e as { code?: string }).code === 'permission-denied')
      return issueOnce(db, uid, holderName, line, guestNames, orderId, 'seat', () => undefined);
    throw e;
  }
}

async function issueOnce(
  db: Firestore, uid: string, holderName: string, line: CartLine, guestNames: string[], orderId: string,
  tables: 'table' | 'seat', seen: (seats: number) => void,
): Promise<{ orderId: string; tickets: number; already?: boolean }> {
  const orderRef = doc(db, 'orders', orderId);
  const eventRef = doc(db, 'events', line.eventId);
  const typeRef = doc(db, 'events', line.eventId, 'ticketTypes', line.typeId);
  const holdingRef = doc(db, 'holdings', `${uid}_${line.eventId}`);

  // Already issued by an earlier try whose answer was lost: done, nothing more to write. (If this order id was never
  // used, older database rules refuse the look-up: that also means "not ordered yet".) Even without this check the
  // rules refuse a second order with the same id, so tickets can never be issued twice.
  try {
    const existing = await getDoc(orderRef);
    if (existing.exists()) {
      if (existing.data().uid !== uid) throw new CheckoutError('This order could not be completed. Please try again.');
      return { orderId, tickets: existing.data().qty as number, already: true };
    }
  } catch (e) {
    if (e instanceof CheckoutError) throw e;
    if ((e as { code?: string }).code !== 'permission-denied') throw e;
  }

  return runTransaction(db, async (tx) => {
    const [evSnap, typeSnap, holdSnap] = await Promise.all([tx.get(eventRef), tx.get(typeRef), tx.get(holdingRef)]);
    if (!evSnap.exists() || !typeSnap.exists()) throw new CheckoutError('This ticket is no longer available.');
    const ev = toEvent(evSnap.id, evSnap.data());
    const type = toType(typeSnap.id, typeSnap.data());
    seen(type.seats);
    if (ev.sellMode !== 'site' || ev.status !== 'published' || isPast(ev)) throw new CheckoutError(`${ev.title} is not on sale here.`);

    let prev = null;
    if (type.prevId) {
      const p = await tx.get(doc(db, 'events', line.eventId, 'ticketTypes', type.prevId));
      prev = p.exists() ? toType(p.id, p.data()) : null;
    }
    const state = releaseState(type, prev ? [type, prev] : [type]);
    if (state !== 'on_sale') throw new CheckoutError(`${type.name} is ${state === 'sold_out' ? 'sold out' : 'not on sale yet'}.`);
    if (type.sold + line.qty > type.capacity) throw new CheckoutError(`Only ${type.capacity - type.sold} left for ${type.name}.`);

    const ticketCount = line.qty * type.seats;
    const held = holdSnap.exists() ? (holdSnap.data().count as number) : 0;
    if (held + ticketCount > MAX_TICKETS_PER_EVENT)
      throw new CheckoutError(`One account can get tickets for up to ${MAX_TICKETS_PER_EVENT} people per event (a VIP table counts each seat).`);

    tx.set(orderRef, {
      uid,
      eventId: ev.id,
      typeId: type.id,
      qty: line.qty,
      price: type.price,
      total: type.price * line.qty,
      ticketCount,
      payment: 'none',
      createdAt: serverTimestamp(),
    });
    tx.update(typeRef, { sold: type.sold + line.qty, lastOrderId: orderId });
    tx.set(holdingRef, { uid, eventId: ev.id, count: held + ticketCount, lastOrderId: orderId });
    const base = {
      uid,
      orderId,
      eventId: ev.id,
      typeId: type.id,
      typeName: type.name,
      eventTitle: ev.title,
      eventStartsAt: ev.startsAt,
      venue: [ev.venue, ev.town].filter(Boolean).join(', '),
      poster: ev.poster,
      price: type.price,
      status: 'valid',
      createdAt: serverTimestamp(),
    };
    const table = type.seats > 1;
    let n = 0;
    for (let unit = 0; unit < line.qty; unit++) {
      // The names typed for this table: guestNames holds one entry per seat, table after table.
      const names = guestNames.slice(unit * type.seats, (unit + 1) * type.seats);
      if (!table || tables === 'table') {
        const guests = table ? packGuests(names, type.seats) : '';
        tx.set(doc(db, 'tickets', `${orderId}_${n++}`), {
          ...base,
          seatLabel: table && line.qty > 1 ? `Table ${unit + 1} of ${line.qty}` : '',
          holderName: holderName.slice(0, 80),
          ...(table ? { admits: type.seats } : {}),
          ...(guests ? { guests } : {}),
        });
        continue;
      }
      // Older rules: one ticket per seat, each with a guest's name (an empty seat gets the buyer's name).
      for (let seat = 0; seat < type.seats; seat++) {
        tx.set(doc(db, 'tickets', `${orderId}_${n++}`), {
          ...base,
          seatLabel: `Seat ${seat + 1} of ${type.seats}${line.qty > 1 ? `, table ${unit + 1}` : ''}`,
          holderName: (names[seat]?.trim() || holderName).slice(0, 80),
        });
      }
    }
    return { orderId, tickets: n };
  });
}
