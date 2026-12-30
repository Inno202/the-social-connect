import { useState } from 'react';
import { StatusPill, type StatusTone } from '../../components/StatusPill';
import { CharCount, Skeleton, Spinner, confirmAction, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import {
  fromLocalInput, saDateTime, saveVendorSettings, toLocalInput, useVendorSettings, type VendorPhase, type VendorSettings,
} from '../../lib/vendorSettings';

const PILL: Record<VendorPhase, { label: string; tone: StatusTone }> = {
  open: { label: 'Open', tone: 'done' },
  before: { label: 'Scheduled', tone: 'new' },
  after: { label: 'Period ended', tone: 'muted' },
  closed: { label: 'Closed', tone: 'muted' },
};

function summary(s: VendorSettings, phase: VendorPhase): string {
  const until = s.closesAt !== null ? ` Closes by itself on ${saDateTime(s.closesAt)}.` : '';
  switch (phase) {
    case 'open': return `Open: vendors can apply on the Become a vendor page.${until}`;
    case 'before': return `Scheduled: opens by itself on ${saDateTime(s.opensAt!)}.${until} Until then the Become a vendor page says when they open.`;
    case 'after': return `Closed: the time period ended on ${saDateTime(s.closesAt!)}. Set new dates or remove them to open again.`;
    default: return 'Closed: the Become a vendor page says applications are closed, and nobody can send a new one.';
  }
}

/** Dashboard → Vendors: open or close stall applications, optionally for a time period, with a note for vendors. */
export function VendorSettingsPanel({ canEdit }: { canEdit: boolean }) {
  const { settings, phase } = useVendorSettings();
  // Edits being typed (null = use the saved value).
  const [note, setNote] = useState<string | null>(null);
  const [opens, setOpens] = useState<string | null>(null);
  const [closes, setCloses] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  if (!settings || !phase) return <Skeleton className="h-40" />;

  const noteText = note ?? settings.note;
  const opensText = opens ?? toLocalInput(settings.opensAt);
  const closesText = closes ?? toLocalInput(settings.closesAt);
  const opensAt = fromLocalInput(opensText);
  const closesAt = fromLocalInput(closesText);
  const dirty = noteText.trim() !== settings.note.trim() || opensAt !== settings.opensAt || closesAt !== settings.closesAt;
  const reset = () => { setNote(null); setOpens(null); setCloses(null); };

  function check(): boolean {
    if (opensAt !== null && closesAt !== null && closesAt <= opensAt) { setError('The closing time must be after the opening time.'); return false; }
    setError('');
    return true;
  }

  async function save(open: boolean, what: 'open' | 'close' | 'save') {
    if (!check()) return;
    if (what === 'close' && !(await confirmAction({ title: 'Close vendor applications?', message: 'The Become a vendor page will say applications are closed, and nobody can send a new one until you open them again. Applications already sent are kept.', confirmLabel: 'Close applications', cancelLabel: 'Keep open', tone: 'danger' }))) return;
    if (open && closesAt !== null && closesAt <= Date.now() && !(await confirmAction({ title: 'That closing time has passed', message: 'Applications would stay closed. Save anyway?', confirmLabel: 'Save anyway', cancelLabel: 'Change the dates' }))) return;
    setBusy(what);
    const next = { open, note: noteText, opensAt, closesAt };
    try {
      await saveVendorSettings(next);
      const period = [opensAt !== null ? `from ${saDateTime(opensAt)}` : '', closesAt !== null ? `until ${saDateTime(closesAt)}` : ''].filter(Boolean).join(' ');
      await logActivity(what === 'close' ? 'Closed vendor applications' : what === 'open' ? 'Opened vendor applications' : 'Changed vendor application settings', 'Vendors', [period, noteText.trim()].filter(Boolean).join(' · '));
      reset();
      toast(what === 'close' ? 'Vendor applications are closed.' : what === 'save' ? 'Saved.' : opensAt !== null && opensAt > Date.now() ? `Vendor applications open on ${saDateTime(opensAt)}.` : 'Vendor applications are open.');
    } catch {
      toast('The setting could not be saved. If this keeps happening, the database rules may need publishing.', 'error');
    } finally { setBusy(null); }
  }

  const pill = PILL[phase];
  return (
    <section className="panel p-5 space-y-4" aria-labelledby="vs-title">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="vs-title" className="t-card">Applications</h3>
          <p className="text-sm text-ink-soft mt-1">{summary(settings, phase)}</p>
        </div>
        <StatusPill tone={pill.tone} className="shrink-0">{pill.label}</StatusPill>
      </div>
      {canEdit ? (
        <>
          <fieldset className="min-w-0">
            <legend className="field-label">Time period (optional)</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <label htmlFor="vs-opens" className="text-sm text-ink-soft">Opens</label>
                <input id="vs-opens" type="datetime-local" className="field num" value={opensText} onChange={(e) => { setOpens(e.target.value); setError(''); }} aria-describedby="vs-period-hint" />
              </div>
              <div className="min-w-0">
                <label htmlFor="vs-closes" className="text-sm text-ink-soft">Closes</label>
                <input id="vs-closes" type="datetime-local" className="field num" value={closesText} onChange={(e) => { setCloses(e.target.value); setError(''); }} aria-describedby="vs-period-hint" />
              </div>
            </div>
            <p id="vs-period-hint" className="mt-2 text-sm text-ink-soft">
              South African time. Applications open and close by themselves at these times. Leave Opens empty to open straight away,
              and Closes empty to stay open until you close them.
            </p>
            {(opensText || closesText) && (
              <button type="button" className="btn btn-outline mt-3" onClick={() => { setOpens(''); setCloses(''); setError(''); }}>Remove time period</button>
            )}
            {error && <p className="field-error" role="alert">{error}</p>}
          </fieldset>
          <div className="min-w-0">
            <label htmlFor="vs-note" className="field-label">Message while not open (optional)</label>
            <textarea id="vs-note" rows={2} maxLength={300} className="field" placeholder="For example: Stalls for Summer Blow 2027. We reply within a week." value={noteText} onChange={(e) => setNote(e.target.value)} aria-describedby="vs-note-count" />
            <CharCount id="vs-note-count" value={noteText} max={300} />
          </div>
          <div className="even-row [--even-min:12rem]">
            {settings.open
              ? <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => save(false, 'close')}>{busy === 'close' && <Spinner label="Saving" />} Close applications</button>
              : <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => save(true, 'open')}>{busy === 'open' && <Spinner label="Saving" />} {opensAt !== null && opensAt > Date.now() ? 'Schedule applications' : 'Open applications'}</button>}
            {dirty && (
              <button type="button" className="btn btn-outline" disabled={!!busy} onClick={() => save(settings.open, 'save')}>{busy === 'save' && <Spinner label="Saving" />} Save changes</button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-ink-soft">Only admins can open or close applications.</p>
      )}
    </section>
  );
}
