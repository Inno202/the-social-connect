import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where, type Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useEvents } from '../../lib/data';
import { rands, randsPlain, shortDate } from '../../lib/format';
import { Skeleton } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import { admitsOf, admittedOf, guestList, leftOf } from '../../lib/ticket';
import type { Ticket } from '../../lib/types';
import { promoLabel, type Promo } from '../../lib/promo';
import { loadPromos } from './adminData';

/** Stops spreadsheet formulas being smuggled in through names. */
export function csvCell(v: unknown): string {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function Reports() {
  const { events } = useEvents({ includeDrafts: true });
  const sold = useMemo(() => (events ?? []).filter((e) => e.sellMode === 'site').sort((a, b) => b.startsAt.localeCompare(a.startsAt)), [events]);
  const [eventId, setEventId] = useState('');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [codes, setCodes] = useState<Promo[]>([]);
  // What the orders came to (null until read, or if they cannot be read): the real figure once specials and codes apply.
  const [ordersTotal, setOrdersTotal] = useState<number | null>(null);
  useEffect(() => {
    if (!db || !eventId) return;
    setOrdersTotal(null);
    return onSnapshot(
      query(collection(db, 'orders'), where('eventId', '==', eventId)),
      (s) => setOrdersTotal(s.docs.reduce((n, d) => n + (Number(d.data().total) || 0), 0)),
      () => setOrdersTotal(null),
    );
  }, [eventId]);
  useEffect(() => { if (!eventId && sold[0]) setEventId(sold[0].id); }, [sold, eventId]);
  useEffect(() => {
    if (!db || !eventId) return;
    setTickets(null);
    return onSnapshot(query(collection(db, 'tickets'), where('eventId', '==', eventId)), (s) => setTickets(s.docs.map((d) => ({ ...(d.data() as Ticket), id: d.id }))), () => setTickets([]));
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;
    let live = true;
    setCodes([]);
    loadPromos(eventId).then((c) => live && setCodes(c), () => undefined);
    return () => { live = false; };
  }, [eventId]);

  const ev = sold.find((e) => e.id === eventId);
  const types = ev?.ticketTypes ?? [];
  // People, not tickets, for the door: a VIP table's one ticket lets the whole table in, a few at a time if need be.
  const peopleIn = tickets?.reduce((n, t) => n + (t.status === 'cancelled' ? 0 : admittedOf(t)), 0) ?? 0;
  const toCome = tickets?.reduce((n, t) => n + leftOf(t), 0) ?? 0;
  // A ticket passed to a friend shows as two records (the cancelled original and the friend's copy): count it once.
  const issued = tickets?.filter((t) => !(t.status === 'cancelled' && t.transferredTo)).length ?? 0;
  // Full price of everything sold, less what promo codes took off.
  const given = codes.reduce((n, c) => n + c.given, 0);
  const fullValue = types.reduce((n, t) => n + t.price * t.sold, 0);
  const value = ordersTotal ?? fullValue - given;

  function exportCsv() {
    if (!tickets || !ev) return;
    const head = ['Holder', 'Ticket type', 'Seat or table', 'Admits', 'People in', 'Guests', 'Status', 'Scanned at', 'Ticket code', 'Order'];
    const rows = tickets.map((t) => [
      t.holderName, t.typeName, t.seatLabel, admitsOf(t), t.status === 'cancelled' ? 0 : admittedOf(t), guestList(t).join('; '),
      t.status === 'cancelled' && t.transferredTo ? 'transferred' : t.status, t.usedAt ? new Date((t.usedAt as Timestamp).toMillis()).toISOString() : '', t.id, t.orderId,
    ]);
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendees-${ev.id}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    void logActivity('Exported attendees', ev.title, `${tickets.length} rows`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <h2 className="t-section">Reports</h2>
        <div className="w-full sm:w-80">
          <label htmlFor="rep-ev" className="field-label">Event</label>
          <select id="rep-ev" className="field" value={eventId} onChange={(e) => setEventId(e.target.value)}>
            {sold.map((e) => <option key={e.id} value={e.id}>{e.title} · {shortDate(e.startsAt)}</option>)}
          </select>
        </div>
      </div>
      {!ev && <p className="text-ink-soft">No events are sold on this site yet.</p>}
      {ev && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 items-stretch">
            {[
              ['Tickets issued', tickets ? String(issued) : '…'],
              ['People scanned in', tickets ? String(peopleIn) : '…'],
              ['People still to arrive', tickets ? String(toCome) : '…'],
              [value < fullValue ? 'Ticket value after specials and promo codes (not charged)' : 'Ticket value (not charged)', randsPlain(value)],
            ].map(([k, v]) => (
              <div key={k} className="panel p-5 flex flex-col min-w-0"><p className="text-sm text-ink-soft">{k}</p><p className="t-section mt-auto pt-1 num break-any">{v}</p></div>
            ))}
          </div>
          <div className="panel p-5 overflow-x-auto">
            <table className="w-full text-sm num min-w-[520px]">
              <thead><tr className="text-left text-ink-soft"><th className="py-2 pr-3 font-semibold">Ticket type</th><th className="py-2 pr-3 font-semibold">Price</th><th className="py-2 pr-3 font-semibold">Sold</th><th className="py-2 pr-3 font-semibold">Allocation</th><th className="py-2 font-semibold">People</th></tr></thead>
              <tbody>
                {types.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <td className="py-2.5 pr-3 font-semibold">{t.group}: {t.name}</td>
                    <td className="py-2.5 pr-3">{rands(t.price)}</td>
                    <td className="py-2.5 pr-3">{t.sold}{t.seats > 1 ? ` tables` : ''}</td>
                    <td className="py-2.5 pr-3">{t.capacity}</td>
                    <td className="py-2.5">{t.sold * t.seats}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {codes.length > 0 && (
            <div className="panel p-5 overflow-x-auto">
              <h3 className="font-bold mb-2">Promo codes</h3>
              <table className="w-full text-sm num min-w-[520px]">
                <thead><tr className="text-left text-ink-soft"><th className="py-2 pr-3 font-semibold">Code</th><th className="py-2 pr-3 font-semibold">Discount</th><th className="py-2 pr-3 font-semibold">Tickets used</th><th className="py-2 pr-3 font-semibold">Discount given</th><th className="py-2 font-semibold">State</th></tr></thead>
                <tbody>
                  {codes.map((c) => (
                    <tr key={c.code} className="border-t border-line">
                      <td className="py-2.5 pr-3 font-semibold tracking-wide">{c.code}</td>
                      <td className="py-2.5 pr-3">{promoLabel(c)}</td>
                      <td className="py-2.5 pr-3">{c.used}{c.maxUses ? ` of ${c.maxUses}` : ''}</td>
                      <td className="py-2.5 pr-3">{randsPlain(c.given)}</td>
                      <td className="py-2.5">{c.active ? 'On' : 'Off'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!tickets ? <Skeleton className="h-12 w-56" /> : (
            <button type="button" className="btn btn-primary btn-block sm:w-auto" onClick={exportCsv} disabled={tickets.length === 0}>
              Export attendees (CSV)
            </button>
          )}
        </>
      )}
    </div>
  );
}
