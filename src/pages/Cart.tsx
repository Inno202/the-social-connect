import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Trash2 } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { Poster } from '../components/Poster';
import { Skeleton, confirmAction, toast } from '../components/ui';
import { useCart, cart } from '../lib/cart';
import { useEvents } from '../lib/data';
import { longDate, rands, randsPlain } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useTitle } from '../lib/useTitle';
import { PromoBox, useFreshPromos } from '../components/PromoBox';
import { appliesTo, unitPrice, usePromos } from '../lib/promo';
import type { MsbEvent, TicketType } from '../lib/types';

/** One cart line with its price: "price" is per ticket after any promo code, "promo" the code that applies to it. */
export interface PricedLine { event: MsbEvent; type: TicketType; qty: number; price: number; promo: string | null }

export function usePricedCart() {
  const lines = useCart();
  const { events, loading } = useEvents();
  const applied = usePromos();
  useFreshPromos(lines.map((l) => l.eventId));
  const priced: PricedLine[] = [];
  const missing: typeof lines = [];
  lines.forEach((l) => {
    const event = events?.find((e) => e.id === l.eventId);
    const type = event?.ticketTypes?.find((t) => t.id === l.typeId);
    const p = applied[l.eventId];
    const promo = p && type && appliesTo(p, type.id) ? p.code : null;
    if (event && type) priced.push({ event, type, qty: l.qty, price: unitPrice(type.price, promo ? p : null), promo });
    else missing.push(l);
  });
  const byEvent: { event: MsbEvent; lines: PricedLine[] }[] = [];
  priced.forEach((p) => {
    let g = byEvent.find((x) => x.event.id === p.event.id);
    if (!g) byEvent.push((g = { event: p.event, lines: [] }));
    g.lines.push(p);
  });
  const total = priced.reduce((n, p) => n + p.price * p.qty, 0);
  const saved = priced.reduce((n, p) => n + (p.type.price - p.price) * p.qty, 0);
  // One ticket per item: a VIP table is one ticket that lets the whole table in.
  const tickets = priced.reduce((n, p) => n + p.qty, 0);
  return { priced, byEvent, total, saved, tickets, loading: loading && lines.length > 0, missing };
}

export default function Cart() {
  useTitle('Cart');
  const { byEvent, total, saved, tickets, loading } = usePricedCart();
  const { user } = useAuth();
  const nav = useNavigate();

  return (
    <>
      <PageHero title="Your cart" photo="/photos/springblow-crowd-night-barrier" position="center 60%" />
      <div className="wrap max-w-3xl py-12 md:py-16">
        {loading && <div className="space-y-3" role="status" aria-label="Loading cart"><Skeleton className="h-40" /><Skeleton className="h-24" /></div>}
        {!loading && byEvent.length === 0 && (
          <div className="panel p-8">
            <h2 className="t-card">Your cart is empty</h2>
            <p className="mt-2 text-ink-soft">Choose an event and add tickets to see them here.</p>
            <Link to="/events" className="btn btn-primary mt-6">See events</Link>
          </div>
        )}
        <div className="space-y-6">
          {byEvent.map(({ event, lines }) => (
            <section key={event.id} className="panel p-5 sm:p-6" aria-labelledby={`cart-${event.id}`}>
              <div className="flex items-center gap-4">
                <div className="size-16 rounded-2xl overflow-hidden bg-mist shrink-0"><Poster event={event} sizes="64px" /></div>
                <div className="min-w-0">
                  <h2 id={`cart-${event.id}`} className="t-card-lg line-clamp-2">{event.title}</h2>
                  <p className="text-sm text-ink-soft num">{longDate(event.startsAt)}</p>
                </div>
              </div>
              <ul className="mt-5 divide-y divide-line">
                {lines.map(({ type, qty, price, promo }) => (
                  <li key={type.id} className="py-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold break-any">{type.group}: {type.name}</p>
                      <p className="text-sm text-ink-soft num">
                        {qty} × {rands(price)}{promo && <> <s aria-label={`was ${rands(type.price)}`}>{rands(type.price)}</s> with {promo}</>}{type.seats > 1 ? ` · ${qty === 1 ? 'one ticket' : `${qty} tickets`}, admits ${type.seats}${qty > 1 ? ' each' : ''}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <p className="font-bold num mr-1">{price === 0 ? 'Free' : randsPlain(price * qty)}</p>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        aria-label={`Remove ${type.name} from cart`}
                        onClick={async () => {
                          const what = qty === 1 ? type.name : `${qty} × ${type.name}`;
                          if (!(await confirmAction({ title: `Remove ${what}?`, message: 'It is taken out of your cart. You can add it again from the event page.', confirmLabel: 'Remove', tone: 'danger' }))) return;
                          cart.set(event.id, type.id, 0);
                          toast(`${type.name} removed from your cart`, 'info');
                        }}
                      >
                        <Trash2 aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-2"><PromoBox eventId={event.id} types={event.ticketTypes ?? []} compact /></div>
              <Link to={`/events/${event.id}/tickets`} className="link text-sm inline-flex min-h-[44px] items-center mt-1">Change tickets</Link>
            </section>
          ))}
        </div>

        {byEvent.length > 0 && (
          <div className="mt-8 panel p-6">
            <div className="flex items-baseline justify-between gap-4">
              <p className="font-semibold">Total <span className="text-ink-soft font-normal num">({tickets} {tickets === 1 ? 'ticket' : 'tickets'})</span></p>
              <p className="t-section num">{total === 0 ? 'Free' : randsPlain(total)}</p>
            </div>
            {saved > 0 && <p className="mt-1 text-sm font-semibold text-leaf-deep text-right num">You save {randsPlain(saved)} with your promo code</p>}
            <p className="mt-3 text-sm text-ink-soft">{user ? 'No payment is taken on this site yet. Checkout issues your tickets without charging you.' : 'You need to sign in to check out, so your tickets are saved to your account. No payment is taken on this site yet.'}</p>
            <div className="even-row [--even-min:11rem] mt-5">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => nav(user ? '/checkout' : '/account?next=/checkout')}>
              {user ? 'Checkout' : 'Sign in to check out'} <ArrowRight className="btn-arrow text-lime" aria-hidden />
            </button>
            <button
              type="button"
              className="btn btn-outline btn-lg"
              onClick={async () => {
                if (await confirmAction({ title: 'Empty your cart?', message: 'All tickets in your cart will be removed.', confirmLabel: 'Empty cart', tone: 'danger' })) cart.clear();
              }}
            >
              Empty cart
            </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
