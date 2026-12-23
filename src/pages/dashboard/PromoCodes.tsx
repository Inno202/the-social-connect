import { useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Dialog, NumberField } from '../../components/ui';
import { rands } from '../../lib/format';
import { CODE_RE, normaliseCode, promoLabel, usesLeft, type Promo } from '../../lib/promo';
import type { TicketType } from '../../lib/types';

export const blankPromo = (): Promo => ({ code: '', kind: 'percent', value: 10, maxUses: 0, used: 0, given: 0, active: true, typeIds: [], endsAt: null });

// Dates are typed in South African time (UTC+2, no daylight saving).
const SAST = 2 * 3600e3;
export const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) + SAST).toISOString().slice(0, 16) : '');
export const fromLocal = (date: string, time: string) => (date ? new Date(`${date}T${time || '23:59'}:00+02:00`).toISOString() : null);
export const endText = (iso: string) => new Date(iso).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Short state for the staff list: what a buyer would meet today. */
function promoStatus(p: Promo): string {
  if (!p.active) return 'Switched off';
  if (p.endsAt && Date.parse(p.endsAt) <= Date.now()) return 'Ended';
  if (usesLeft(p) <= 0) return 'Used up';
  return 'On';
}

/** Staff form dialog: one promo code. The code itself cannot change once saved (it is the record's name). */
function PromoDialog({ value, isNew, taken, types, onSave, onClose }: {
  value: Promo | null; isNew: boolean; taken: string[]; types: TicketType[]; onSave: (p: Promo) => void; onClose: () => void;
}) {
  const [p, setP] = useState<Promo | null>(value);
  const [err, setErr] = useState<Record<string, string>>({});
  const [limited, setLimited] = useState(false);
  useEffect(() => { setP(value); setErr({}); setLimited(!!value && value.typeIds.length > 0); }, [value]);
  const set = (patch: Partial<Promo>) => p && setP({ ...p, ...patch });
  const local = toLocal(p?.endsAt ?? null);
  const [endDate, endTime] = [local.slice(0, 10), local.slice(11, 16)];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!p) return;
    const code = normaliseCode(p.code);
    const errs: Record<string, string> = {};
    if (isNew && !CODE_RE.test(code)) errs['pc-code'] = 'Use 3 to 20 letters, numbers or dashes, for example SUMMER20.';
    else if (isNew && taken.includes(code)) errs['pc-code'] = `${code} is already a code for this event.`;
    if (p.kind === 'percent' && (p.value < 1 || p.value > 100)) errs['pc-value'] = 'Choose 1 to 100 percent.';
    if (p.kind === 'amount' && p.value < 1) errs['pc-value'] = 'Choose at least R1 off.';
    if (limited && p.typeIds.length === 0) errs['pc-types'] = 'Tick at least one ticket type, or tick “All of this event’s tickets”.';
    if (p.maxUses > 0 && p.maxUses < p.used) errs['pc-max'] = `${p.used} tickets already used this code, so the limit cannot be lower.`;
    setErr(errs);
    const first = Object.keys(errs)[0];
    if (first) { (document.getElementById(first) ?? document.querySelector<HTMLElement>(`[data-err="${first}"]`))?.focus(); return; }
    onSave({ ...p, code, typeIds: limited ? p.typeIds : [] });
  }

  return (
    <Dialog
      open={!!value}
      onClose={onClose}
      wide
      title={isNew ? 'New promo code' : `Edit ${value?.code ?? 'promo code'}`}
      footer={
        <div className="even-row [--even-min:9rem]">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" form="promo-form" className="btn btn-primary">Save promo code</button>
        </div>
      }
    >
      {p && (
        <form id="promo-form" noValidate className="space-y-5" onSubmit={submit}>
          <div className="min-w-0">
            <label htmlFor="pc-code" className="field-label">Code</label>
            <input
              id="pc-code"
              className="field uppercase num"
              value={p.code}
              maxLength={20}
              disabled={!isNew}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="SUMMER20"
              onChange={(e) => { set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') }); setErr((x) => ({ ...x, 'pc-code': '' })); }}
              aria-invalid={!!err['pc-code']}
              aria-describedby={err['pc-code'] ? 'pc-code-err' : 'pc-code-help'}
            />
            {err['pc-code'] ? <p id="pc-code-err" className="field-error">{err['pc-code']}</p>
              : <p id="pc-code-help" className="field-help">{isNew ? 'What buyers type. Capitals, numbers and dashes.' : 'A saved code cannot be renamed. Switch it off and add a new one instead.'}</p>}
          </div>

          <div className="space-y-2">
            <p id="pc-kind" className="field-label">Discount</p>
            <div role="radiogroup" aria-labelledby="pc-kind" className="even-row [--even-min:8rem]" data-chips>
              {([['percent', 'Percent off'], ['amount', 'Rands off']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={p.kind === k} className="btn btn-chip" onClick={() => set({ kind: k, value: k === 'percent' ? Math.min(p.value, 100) : p.value })}>{l}</button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-start">
            <div className="min-w-0">
              <label htmlFor="pc-value" className="field-label">{p.kind === 'percent' ? 'Percent off each ticket' : 'Rands off each ticket'}</label>
              <NumberField id="pc-value" min={0} max={p.kind === 'percent' ? 100 : 100000} value={p.value} onChange={(n) => { set({ value: n ?? 0 }); setErr((x) => ({ ...x, 'pc-value': '' })); }} aria-invalid={!!err['pc-value']} aria-describedby={err['pc-value'] ? 'pc-value-err' : 'pc-value-help'} />
              {err['pc-value'] ? <p id="pc-value-err" className="field-error">{err['pc-value']}</p>
                : <p id="pc-value-help" className="field-help">{p.kind === 'percent' ? '100 makes the ticket free.' : 'A ticket never goes below free.'}</p>}
            </div>
            <div className="min-w-0">
              <label htmlFor="pc-max" className="field-label">Ticket limit</label>
              <NumberField id="pc-max" min={0} max={100000} value={p.maxUses} onChange={(n) => { set({ maxUses: n ?? 0 }); setErr((x) => ({ ...x, 'pc-max': '' })); }} aria-invalid={!!err['pc-max']} aria-describedby={err['pc-max'] ? 'pc-max-err' : 'pc-max-help'} />
              {err['pc-max'] ? <p id="pc-max-err" className="field-error">{err['pc-max']}</p>
                : <p id="pc-max-help" className="field-help num">How many tickets may use it in total. 0 means no limit.{p.used > 0 ? ` ${p.used} used so far.` : ''}</p>}
            </div>
            <div className="min-w-0">
              <label htmlFor="pc-end" className="field-label">Last day (optional)</label>
              <input id="pc-end" type="date" className="field" value={endDate} onChange={(e) => set({ endsAt: fromLocal(e.target.value, endTime) })} aria-describedby="pc-end-help" />
              <p id="pc-end-help" className="field-help">Leave empty to keep it open until you switch it off.</p>
            </div>
            <div className="min-w-0">
              <label htmlFor="pc-endtime" className="field-label">Until (SAST)</label>
              <input id="pc-endtime" type="time" className="field" value={endTime} disabled={!endDate} onChange={(e) => set({ endsAt: fromLocal(endDate, e.target.value) })} />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="field-label">Works on</legend>
            <label className="check-row">
              <input type="checkbox" className="check" data-err="pc-types" checked={!limited} onChange={(e) => { setLimited(!e.target.checked); set({ typeIds: [] }); setErr((x) => ({ ...x, 'pc-types': '' })); }} aria-describedby={err['pc-types'] ? 'pc-types-err' : undefined} />
              <span>All of this event's tickets</span>
            </label>
            {limited && types.map((t) => (
              <label key={t.id} className="check-row pl-6">
                <input
                  type="checkbox"
                  className="check"
                  checked={p.typeIds.includes(t.id)}
                  onChange={(e) => {
                    set({ typeIds: e.target.checked ? [...p.typeIds, t.id] : p.typeIds.filter((x) => x !== t.id) });
                    setErr((x) => ({ ...x, 'pc-types': '' }));
                  }}
                />
                <span className="break-any">{t.group}: {t.name || 'unnamed'} <span className="text-ink-soft num">({rands(t.price)})</span></span>
              </label>
            ))}
            {err['pc-types'] && <p id="pc-types-err" className="field-error">{err['pc-types']}</p>}
            {limited && types.length === 0 && <p className="field-help">Add ticket types first to limit the code to some of them.</p>}
          </fieldset>

          <label className="check-row">
            <input type="checkbox" className="check" checked={p.active} onChange={(e) => set({ active: e.target.checked })} />
            <span>Switched on (buyers can use it)</span>
          </label>
        </form>
      )}
    </Dialog>
  );
}

/** The Promo codes part of the event editor (inside the event form). Codes are saved together with the event. */
export function PromoSection({ promos, setPromos, saved, types, problem, onEdit }: {
  promos: Promo[]; setPromos: (p: Promo[]) => void; saved: Promo[]; types: TicketType[]; problem: string; onEdit: (p: Promo) => void;
}) {
  const typeName = (id: string) => types.find((t) => t.id === id)?.name || 'a removed ticket type';
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h4 id="promo-h" className="font-bold">Promo codes</h4>
        <button type="button" className="btn btn-outline shrink-0" onClick={() => onEdit(blankPromo())} disabled={!!problem}>Add promo code</button>
      </div>
      {problem ? <p className="text-sm text-danger font-semibold" role="alert">{problem}</p>
        : promos.length === 0 && <p className="text-sm text-ink-soft">No promo codes yet. Buyers type a code on the tickets page to get the discount.</p>}
      <ul className="space-y-2" aria-labelledby="promo-h">
        {promos.map((p) => {
          const status = promoStatus(p);
          const fresh = !saved.some((s) => s.code === p.code);
          return (
            <li key={p.code} className="rounded-2xl border border-line p-3 pl-4 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="font-semibold break-any">
                  <span className="num tracking-wide">{p.code}</span> · {promoLabel(p)}
                  <span className={`ml-2 text-sm font-semibold ${status === 'On' ? 'text-leaf-deep' : 'text-ink-soft'}`}>{status}</span>
                </p>
                <p className="text-sm text-ink-soft num">
                  {p.used}{p.maxUses ? ` of ${p.maxUses}` : ''} tickets used{p.given ? ` · ${rands(p.given)} given` : ''}
                  {p.typeIds.length ? ` · only ${p.typeIds.map(typeName).join(', ')}` : ''}
                  {p.endsAt ? ` · until ${endText(p.endsAt)}` : ''}
                  {fresh ? ' · not saved yet' : ''}
                </p>
              </div>
              <button type="button" className="icon-btn icon-btn-ghost" aria-label={`Edit ${p.code}`} onClick={() => onEdit(p)}><Pencil aria-hidden /></button>
              <button
                type="button"
                className="icon-btn icon-btn-danger"
                aria-label={`Remove ${p.code}`}
                disabled={p.used > 0}
                title={p.used > 0 ? 'Tickets used this code: switch it off instead' : undefined}
                onClick={() => setPromos(promos.filter((x) => x.code !== p.code))}
              >
                <Trash2 aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The promo code dialog. Rendered outside the event form: a form inside a form would save the event instead. */
export function PromoEditor({ editing, setEditing, promos, setPromos, types }: {
  editing: Promo | null; setEditing: (p: Promo | null) => void; promos: Promo[]; setPromos: (p: Promo[]) => void; types: TicketType[];
}) {
  const isNew = !!editing && !promos.some((p) => p.code === editing.code && editing.code !== '');
  return (
      <PromoDialog
        value={editing}
        isNew={isNew}
        taken={promos.map((p) => p.code)}
        types={types}
        onClose={() => setEditing(null)}
        onSave={(p) => {
          setPromos((promos.some((x) => x.code === p.code) ? promos.map((x) => (x.code === p.code ? p : x)) : [...promos, p]).sort((a, b) => a.code.localeCompare(b.code)));
          setEditing(null);
        }}
      />
  );
}
