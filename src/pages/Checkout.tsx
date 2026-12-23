import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Info } from 'lucide-react';
import { Steps } from '../components/Steps';
import { Spinner, Skeleton, toast } from '../components/ui';
import { AgeNotice } from '../components/Layout';
import { usePricedCart, type PricedLine } from './Cart';
import { useAuth } from '../lib/auth';
import { db } from '../lib/firebase';
import { cart, useCart } from '../lib/cart';
import { promos } from '../lib/promo';
import { issueLine, newOrderId, CheckoutError } from '../lib/checkout';
import { perOrderLimit } from '../lib/eventState';
import { reportError } from '../lib/errorLog';
import { withQueue, QueueLeft, QueueTimeout, type WaitInfo } from '../lib/queue';
import { WaitingRoom } from '../components/WaitingRoom';
import { rands, randsPlain } from '../lib/format';
import { useTitle } from '../lib/useTitle';

type Stage = 'Details' | 'Pay' | 'Success';

function Summary({ priced, total, saved, tickets }: { priced: PricedLine[]; total: number; saved: number; tickets: number }) {
  return (
    <aside className="panel p-6 md:sticky md:top-24" aria-labelledby="summary-title">
      <h2 id="summary-title" className="t-card">Your order</h2>
      <ul className="mt-4 divide-y divide-line">
        {priced.map((p) => (
          <li key={p.event.id + p.type.id} className="py-3 flex justify-between gap-4">
            <span className="min-w-0">
              <span className="block font-semibold break-any">{p.event.shortTitle}: {p.type.name}</span>
              <span className="text-sm text-ink-soft num">
                {p.qty} × {rands(p.price)}{p.price < p.type.price && <> <s aria-label={`was ${rands(p.type.price)}`}>{rands(p.type.price)}</s>{p.promo ? <> with {p.promo}</> : ' special'}</>}
                {p.type.seats > 1 ? `, admits ${p.type.seats}${p.qty > 1 ? ' each' : ''}` : ''}
              </span>
            </span>
            <span className="font-bold num shrink-0">{p.price === 0 ? 'Free' : randsPlain(p.price * p.qty)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 pt-4 border-t border-ink flex items-baseline justify-between gap-3">
        <span className="font-semibold">Total <span className="font-normal text-ink-soft num">({tickets} {tickets === 1 ? 'ticket' : 'tickets'})</span></span>
        <span className="t-section num">{total === 0 ? 'Free' : randsPlain(total)}</span>
      </div>
      {saved > 0 && <p className="mt-1 text-sm font-semibold text-leaf-deep text-right num">You save {randsPlain(saved)}</p>}
      {total > 0 && <p className="mt-1 text-sm text-ink-soft text-right">Charged today: R0</p>}
    </aside>
  );
}

export default function Checkout() {
  useTitle('Checkout');
  const { user, profile, ready } = useAuth();
  const { priced, byEvent, total, saved, tickets, loading, missing } = usePricedCart();
  const rawLines = useCart();
  const [stage, setStage] = useState<Stage>('Details');
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [adult, setAdult] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [guests, setGuests] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState<WaitInfo | null>(null);
  const leave = useRef<AbortController | null>(null);
  const [issued, setIssued] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    if (profile?.name && !name) setName(profile.name);
  }, [profile, name]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stage]);

  if (!ready) return <div className="wrap max-w-5xl py-10"><Skeleton className="h-60" /></div>;
  if (!user) return <Navigate to="/account?next=/checkout" replace />;
  if (stage !== 'Success' && !busy && rawLines.length === 0) return <Navigate to="/cart" replace />;
  if (stage !== 'Success' && !busy && (loading || priced.length === 0))
    return <div className="wrap max-w-5xl py-10 space-y-3" role="status" aria-label="Loading your cart"><Skeleton className="h-12" /><Skeleton className="h-60" /></div>;

  const needs18 = byEvent.some((g) => g.event.is18Plus);

  function next() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter the name to print on the tickets.';
    if (needs18 && !adult) e.adult = 'These events are 18+. Confirm that everyone on these tickets is 18 or older.';
    if (!agree) e.agree = 'Please accept the Terms to continue.';
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    setStage('Pay');
  }

  async function confirm() {
    if (!db || !user) return;
    // A line over its ticket's per-order limit would fail on its own after other lines went through: stop first.
    const over = priced.find((p) => p.qty > perOrderLimit(p.type));
    if (over) { toast(`${over.type.name}: up to ${perOrderLimit(over.type)} per order. Lower the number in your cart.`, 'error'); return; }
    const fs = db;
    setBusy(true);
    leave.current = new AbortController();
    const fails: string[] = [];
    let count = 0;
    for (const p of priced) {
      if (leave.current.signal.aborted) break;
      // One order id per line for every try, so retries can never issue the same tickets twice.
      const orderId = newOrderId(fs);
      try {
        // Busy moments: tried again automatically behind a waiting screen instead of failing.
        const r = await withQueue(
          () => issueLine(fs, user.uid, name.trim(), { eventId: p.event.id, typeId: p.type.id, qty: p.qty }, guests[`${p.event.id}|${p.type.id}`] ?? [], orderId, p.promo),
          { onWait: setWait, signal: leave.current.signal },
        );
        count += r.tickets;
        cart.set(p.event.id, p.type.id, 0);
      } catch (err) {
        const known = err instanceof CheckoutError || err instanceof QueueTimeout || err instanceof QueueLeft;
        if (!known) reportError('checkout', err, p.type.name);
        fails.push(known ? err.message : `${p.type.name}: could not be issued. Please try again.`);
      }
    }
    // A code is finished with once every ticket for its event is issued; one still in the cart keeps its code.
    for (const ev of new Set(priced.map((p) => p.event.id))) if (!cart.get().some((l) => l.eventId === ev)) promos.set(ev, null);
    setBusy(false);
    setIssued(count);
    setFailed(fails);
    if (count > 0) setStage('Success');
    else toast(fails[0] ?? 'Your tickets could not be issued.', 'error');
  }

  return (
    <div className="wrap max-w-5xl py-8 md:py-12">
      <WaitingRoom wait={wait} onLeave={() => leave.current?.abort()} />
      <div className="max-w-3xl"><Steps current={stage} /></div>

      {stage === 'Details' && (
        <div className="mt-10 grid grid-cols-1 md:grid-cols-5 gap-10 items-start">
          <form className="md:col-span-3 space-y-6 min-w-0" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
            <h1 className="t-title">Your <span className="text-leaf">details</span></h1>
            <div className="panel p-6 space-y-5">
              <div>
                <label htmlFor="name" className="field-label">Name on the tickets</label>
                <input id="name" className="field" value={name} onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: '' })); }} maxLength={80} autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-err' : undefined} />
                {errors.name && <p id="name-err" className="field-error">{errors.name}</p>}
              </div>
              <div>
                <p className="field-label">Email</p>
                <p className="text-ink-soft break-any">{user.email}</p>
                <p className="field-help">Your tickets are saved to this account.</p>
              </div>
            </div>
            {priced.filter((p) => p.type.seats > 1).map((p) => {
              const key = `${p.event.id}|${p.type.id}`;
              const list = guests[key] ?? [];
              return (
                <fieldset key={key} className="panel p-6 space-y-4">
                  <legend className="sr-only">Guest names for {p.type.name}</legend>
                  <h2 className="t-card">{p.type.name}: <span className="text-leaf">guests</span></h2>
                  <p className="text-sm text-ink-soft">
                    {p.qty > 1 ? 'Each table gets one ticket' : 'The table gets one ticket'} with one QR code that lets all {p.type.seats} guests in.
                    Names are optional: they are printed on the ticket for the door team, and you can add or change them later in Ticket history.
                  </p>
                  {Array.from({ length: p.qty }, (_, u) => (
                    <div key={u} className="space-y-3">
                      {p.qty > 1 && <h3 className="font-bold">Table {u + 1}</h3>}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 items-start">
                        {Array.from({ length: p.type.seats }, (_, seat) => {
                          const i = u * p.type.seats + seat;
                          const id = `guest-${p.type.id}-${i}`;
                          return (
                            <div key={id} className="min-w-0">
                              <label htmlFor={id} className="field-label">{p.qty > 1 ? `Table ${u + 1}, guest ${seat + 1}` : `Guest ${seat + 1}`}</label>
                              <input
                                id={id}
                                className="field"
                                maxLength={80}
                                autoComplete="off"
                                placeholder="Optional"
                                value={list[i] ?? ''}
                                onChange={(e) => {
                                  const nextList = [...list];
                                  nextList[i] = e.target.value;
                                  setGuests({ ...guests, [key]: nextList });
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </fieldset>
              );
            })}
            <div className="panel p-6 space-y-2">
              {needs18 && (
                <div>
                  <label className="check-row">
                    <input id="adult" type="checkbox" className="check" checked={adult} onChange={(e) => { setAdult(e.target.checked); setErrors((x) => ({ ...x, adult: '' })); }} aria-invalid={!!errors.adult} aria-describedby={errors.adult ? 'adult-err' : undefined} />
                    <span>Everyone on these tickets is 18 or older.</span>
                  </label>
                  {errors.adult && <p id="adult-err" className="field-error">{errors.adult}</p>}
                  <AgeNotice className="mt-2 text-ink-soft" />
                </div>
              )}
              <div>
                <label className="check-row">
                  <input id="agree" type="checkbox" className="check" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErrors((x) => ({ ...x, agree: '' })); }} aria-invalid={!!errors.agree} aria-describedby={errors.agree ? 'agree-err' : undefined} />
                  <span>I accept the <Link to="/terms" className="link" target="_blank">Terms</Link> and the <Link to="/privacy" className="link" target="_blank">Privacy policy</Link>.</span>
                </label>
                {errors.agree && <p id="agree-err" className="field-error">{errors.agree}</p>}
              </div>
            </div>
            {missing.length > 0 && <p className="text-sm text-danger font-semibold" role="alert">Some tickets in your cart are no longer available and will not be issued.</p>}
            <div className="even-row [--even-min:11rem]">
              <button type="submit" className="btn btn-primary btn-lg">Continue <ArrowRight className="btn-arrow text-lime" aria-hidden /></button>
              <Link to="/cart" className="btn btn-outline btn-lg">Back to cart</Link>
            </div>
          </form>
          <div className="md:col-span-2 min-w-0"><Summary priced={priced} total={total} saved={saved} tickets={tickets} /></div>
        </div>
      )}

      {stage === 'Pay' && (
        <div className="mt-10 grid grid-cols-1 md:grid-cols-5 gap-10 items-start">
          <div className="md:col-span-3 space-y-6 min-w-0">
            <h1 className="t-title">{total === 0 ? 'Confirm' : 'Pay'}</h1>
            <div className="band p-5 flex gap-3">
              <Info className="size-5 text-lime shrink-0 mt-0.5" aria-hidden />
              <p><strong>No payment is taken.</strong> Online payments are not switched on yet, so confirming issues your tickets without charging you.</p>
            </div>
            <div className="even-row [--even-min:11rem]">
              <button type="button" className="btn btn-primary btn-lg" onClick={confirm} disabled={busy}>
                {busy ? <><Spinner label="Issuing your tickets" /> Issuing your tickets</> : total === 0 ? 'Get my free tickets' : 'Confirm and get tickets'}
              </button>
              <button type="button" className="btn btn-outline btn-lg" onClick={() => setStage('Details')} disabled={busy}>Back to details</button>
            </div>
          </div>
          <div className="md:col-span-2 min-w-0"><Summary priced={priced} total={total} saved={saved} tickets={tickets} /></div>
        </div>
      )}

      {stage === 'Success' && (
        <div className="mt-10 space-y-6 ticket-in max-w-3xl">
          <div className="band p-8 sm:p-10">
            <CheckCircle2 className="size-10 text-lime" aria-hidden />
            <h1 className="t-title mt-4">Your tickets are <span className="text-lime">ready</span></h1>
            <p className="mt-3 text-white/85 num">{issued} {issued === 1 ? 'ticket was' : 'tickets were'} added to your account. Nothing was charged.</p>
            <Link to="/tickets" className="btn btn-accent btn-lg mt-6">View my tickets <ArrowRight className="btn-arrow" aria-hidden /></Link>
          </div>
          {failed.length > 0 && (
            <div className="panel p-6 border-danger/40" role="alert">
              <h2 className="font-bold text-danger">Some tickets could not be issued</h2>
              <ul className="mt-2 list-disc pl-5 text-ink-soft">{failed.map((f) => <li key={f}>{f}</li>)}</ul>
              <p className="mt-2 text-sm text-ink-soft">They are still in your cart.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
