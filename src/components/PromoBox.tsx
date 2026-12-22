import { useEffect, useRef, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { lookupPromo, promoLabel, promos, usePromos, type Promo } from '../lib/promo';
import { Spinner, toast } from './ui';
import type { TicketType } from '../lib/types';

/** Which ticket types a code works on, in words, when it is not all of them. */
function onlyFor(p: Promo, types: TicketType[]) {
  if (p.typeIds.length === 0) return '';
  const names = types.filter((t) => p.typeIds.includes(t.id)).map((t) => t.name);
  return names.length ? `Only for ${names.join(', ')}.` : 'It does not work on the tickets on sale now.';
}

/**
 * Type a promo code for one event and apply it. The code is checked against the database at once (so a wrong or used
 * up code says so here), kept with the cart on this device, and checked again by the database rules at checkout.
 */
export function PromoBox({ eventId, types, compact = false }: { eventId: string; types: TicketType[]; compact?: boolean }) {
  const applied = usePromos()[eventId] ?? null;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = `promo-${eventId}`;

  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    if (!db) { setError('Promo codes are not available right now.'); return; }
    setChecking(true);
    const r = await lookupPromo(db, eventId, text);
    setChecking(false);
    if (typeof r === 'string') { setError(r); input.current?.focus(); return; }
    promos.set(eventId, r);
    setText('');
    setError('');
    setOpen(false);
    toast(`${r.code} applied: ${promoLabel(r).toLowerCase()}.`);
  }

  const shell = `rounded-[var(--radius-xl)] ${compact ? 'border border-line p-4' : 'bg-mist p-5'}`;

  if (applied)
    return (
      <div className={`${shell} flex items-center gap-3`} role="status" aria-live="polite">
        <Tag className="size-5 shrink-0 text-leaf" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="font-bold break-any"><span className="num tracking-wide">{applied.code}</span> applied</p>
          <p className="text-sm text-ink-soft">{promoLabel(applied)}. {onlyFor(applied, types)}</p>
        </div>
        <button
          type="button"
          className="icon-btn icon-btn-ghost"
          aria-label={`Remove promo code ${applied.code}`}
          onClick={() => { promos.set(eventId, null); toast(`${applied.code} removed.`, 'info'); }}
        >
          <X aria-hidden />
        </button>
      </div>
    );

  if (!open)
    return (
      <button type="button" className={`${shell} w-full flex items-center gap-3 text-left min-h-[44px] hover:bg-line/60 transition-colors`} onClick={() => setOpen(true)} aria-expanded="false" aria-controls={id}>
        <Tag className="size-5 shrink-0" aria-hidden />
        <span className="flex-1 font-semibold">{compact ? 'Have a promo code?' : 'Redeem a promo code'}</span>
        <span className="text-sm font-semibold text-leaf-deep">Add</span>
      </button>
    );

  return (
    <form id={id} className={`${shell} space-y-3`} noValidate onSubmit={apply}>
      <label htmlFor={`${id}-input`} className="field-label flex items-center gap-2"><Tag className="size-4" aria-hidden /> Promo code</label>
      <div className="flex gap-2 items-start">
        <input
          ref={input}
          id={`${id}-input`}
          className="field uppercase num flex-1 min-w-0"
          value={text}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="SUMMER20"
          enterKeyHint="go"
          onChange={(e) => { setText(e.target.value); setError(''); }}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        <button type="submit" className="btn btn-primary shrink-0" disabled={checking}>{checking ? <Spinner label="Checking the code" /> : 'Apply'}</button>
      </div>
      {error && <p id={`${id}-err`} className="field-error" role="alert">{error}</p>}
      <button type="button" className="link text-sm min-h-[44px] inline-flex items-center" onClick={() => { setOpen(false); setError(''); setText(''); }}>Cancel</button>
    </form>
  );
}

/**
 * Re-checks the applied codes for these events against the database (a code saved on this device may since have been
 * switched off, used up or changed). Changed codes are updated; codes that no longer work are removed with a notice.
 */
export function useFreshPromos(eventIds: string[]) {
  const key = [...new Set(eventIds)].sort().join(',');
  useEffect(() => {
    if (!db || !key) return;
    const fs = db;
    let live = true;
    void (async () => {
      for (const ev of key.split(',')) {
        const p = promos.for(ev);
        if (!p) continue;
        const r = await lookupPromo(fs, ev, p.code);
        if (!live) return;
        if (typeof r !== 'string') promos.set(ev, r);
        else if (!/connection/.test(r)) {
          promos.set(ev, null);
          toast(`${r.startsWith('We do not know') ? `${p.code} no longer exists.` : r} The code was removed from your cart.`, 'info');
        }
      }
    })();
    return () => { live = false; };
  }, [key]);
}
