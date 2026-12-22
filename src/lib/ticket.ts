import type { Ticket } from './types';

/** Small helpers for what a ticket lets in. A VIP table is ONE ticket that lets the whole table in (4, 8 …);
 *  older table tickets were one per seat and simply admit 1, like a normal ticket. */

/** Longest guest name kept on a table ticket (the database rules allow the same). */
export const GUEST_NAME_MAX = 80;

/** People this ticket lets in. */
export const admitsOf = (t: Pick<Ticket, 'admits'>): number => Math.max(1, Math.floor(t.admits ?? 1));

/** People already let in on this ticket: all of them once it is used, otherwise those counted in so far. */
export const admittedOf = (t: Pick<Ticket, 'admits' | 'admitted' | 'status'>): number =>
  t.status === 'used' ? admitsOf(t) : Math.min(admitsOf(t), Math.max(0, t.admitted ?? 0));

/** People still to come in on this ticket (none once it is used or cancelled). */
export const leftOf = (t: Pick<Ticket, 'admits' | 'admitted' | 'status'>): number => (t.status === 'valid' ? admitsOf(t) - admittedOf(t) : 0);

/** The guest names on a table ticket, in order. */
export const guestList = (t: Pick<Ticket, 'guests'>): string[] =>
  (t.guests ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

/** Guest names as they are saved: tidied, empty ones dropped, at most one per seat, one per line. */
export function packGuests(names: string[], seats: number): string {
  return names
    .map((s) => s.replace(/\s+/g, ' ').trim().slice(0, GUEST_NAME_MAX))
    .filter(Boolean)
    .slice(0, Math.max(1, seats))
    .join('\n');
}

/** "Admits 8", plus "Table 1 of 2" when one order has several tables. Empty for a ticket that admits one person
 *  (an older seat-by-seat table ticket shows its "Seat 3 of 8"). */
export function tableNote(t: Pick<Ticket, 'admits' | 'seatLabel'>): string {
  return [admitsOf(t) > 1 ? `Admits ${admitsOf(t)}` : '', t.seatLabel].filter(Boolean).join(' · ');
}

const WORDS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN',
  'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN', 'TWENTY'];

/** The stub's heading on the PDF: "ADMIT ONE", "ADMIT EIGHT". */
export const admitLine = (t: Pick<Ticket, 'admits'>): string => `ADMIT ${WORDS[admitsOf(t) - 1] ?? admitsOf(t)}`;
