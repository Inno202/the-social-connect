import { useEffect, useMemo, useState } from 'react';
import { StatusPill, type StatusTone } from '../../components/StatusPill';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, type Timestamp } from 'firebase/firestore';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { StallPhotos } from '../../components/StallPhotos';
import { stallPhotoIds } from '../../lib/stallPhotos';
import { saveVendorSettings, useVendorSettings } from '../../lib/vendorSettings';
import { db, auth } from '../../lib/firebase';
import { useEvents } from '../../lib/data';
import { CharCount, Skeleton, Spinner, confirmAction, toast } from '../../components/ui';
import { logActivity } from '../../lib/activity';
import { csvCell } from './Reports';
import { vendorRef } from '../../components/VendorApplications';
import { randsPlain } from '../../lib/format';
import { VENDOR_CATEGORIES } from '../Vendors';

interface Application {
  id: string; businessName: string; contactName: string; email: string; phone: string; category: string; description: string;
  events: string[]; anyEvent: boolean; needsPower: boolean; link: string; status: 'new' | 'approved' | 'declined'; createdAt: Timestamp | null;
  uid?: string | null; response?: string; fee?: number | null; feePaid?: boolean;
}
type Filter = 'all' | 'new' | 'approved' | 'declined';
const LABEL: Record<Application['status'], string> = { new: 'New', approved: 'Approved', declined: 'Declined' };
const TONE: Record<Application['status'], StatusTone> = { new: 'new', approved: 'done', declined: 'muted' };
const cat = (k: string) => VENDOR_CATEGORIES.find(([c]) => c === k)?.[1] ?? k;

export default function VendorsAdmin() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [filter, setFilter] = useState<Filter>('new');
  const [busy, setBusy] = useState<string | null>(null);
  // Notes being typed, per application (falls back to the saved note).
  const [notes, setNotes] = useState<Record<string, string>>({});
  const noteOf = (a: Application) => notes[a.id] ?? a.response ?? '';
  // Stall fee being typed, per application (rands, as text while typing).
  const [fees, setFees] = useState<Record<string, string>>({});
  const feeText = (a: Application) => fees[a.id] ?? (a.fee != null ? String(a.fee) : '');
  const feeOf = (a: Application): number | null => { const t = feeText(a).replace(/[^0-9]/g, ''); return t ? Math.min(1_000_000, parseInt(t, 10)) : null; };
  const dirty = (a: Application) => noteOf(a) !== (a.response ?? '') || feeOf(a) !== (a.fee ?? null);
  const { events } = useEvents({ includeDrafts: true });
  const { profile } = useAuth();
  const canDelete = profile?.role === 'SUPER_ADMIN' || profile?.role === 'ADMIN';
  const settings = useVendorSettings();
  const [closedNote, setClosedNote] = useState<string | null>(null);
  const noteText = closedNote ?? settings?.note ?? '';

  async function setOpen(open: boolean) {
    if (!settings) return;
    if (!open && !(await confirmAction({ title: 'Close vendor applications?', message: 'The Become a vendor page will say applications are closed, and nobody can send a new one until you open them again. Applications already sent are kept.', confirmLabel: 'Close applications', cancelLabel: 'Keep open', tone: 'danger' }))) return;
    setBusy(open ? 'open' : 'close');
    try {
      await saveVendorSettings({ open, note: noteText });
      await logActivity(open ? 'Opened vendor applications' : 'Closed vendor applications', 'Vendors', noteText.trim());
      setClosedNote(null);
      toast(open ? 'Vendor applications are open.' : 'Vendor applications are closed.');
    } catch { toast('The setting could not be saved. If this keeps happening, the database rules may need publishing.', 'error'); } finally { setBusy(null); }
  }

  async function saveNote() {
    if (!settings) return;
    setBusy('note');
    try {
      await saveVendorSettings({ open: settings.open, note: noteText });
      await logActivity('Changed closed-applications message', 'Vendors', noteText.trim());
      setClosedNote(null);
      toast('Message saved.');
    } catch { toast('The message could not be saved.', 'error'); } finally { setBusy(null); }
  }
  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, 'vendorApplications'), (s) =>
      setApps(s.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<Application, 'id'>) })).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))),
    () => setApps([]));
  }, []);
  const title = (id: string) => events?.find((e) => e.id === id)?.title ?? id;
  const counts = useMemo(() => ({ all: apps?.length ?? 0, new: apps?.filter((a) => a.status === 'new').length ?? 0, approved: apps?.filter((a) => a.status === 'approved').length ?? 0, declined: apps?.filter((a) => a.status === 'declined').length ?? 0 }), [apps]);
  const list = (apps ?? []).filter((a) => filter === 'all' || a.status === filter);

  async function decide(a: Application, status: Application['status']) {
    if (!db || !auth?.currentUser) return;
    const sees = a.uid ? ' They see it on the Become a vendor page.' : '';
    const fee = status === 'approved' ? feeOf(a) : null;
    if (status === 'declined' && a.status !== 'declined' && !(await confirmAction({ title: `Decline ${a.businessName}?`, message: `The application is marked as declined.${sees}`, confirmLabel: 'Decline', tone: 'danger' }))) return;
    if (status === 'approved' && fee && (a.status !== 'approved' || fee !== a.fee) && !(await confirmAction({ title: `Approve ${a.businessName}?`, message: `They are charged a stall fee of ${randsPlain(fee)}, paid outside the site.${sees}`, confirmLabel: 'Approve' }))) return;
    setBusy(a.id + status);
    try {
      await updateDoc(doc(db, 'vendorApplications', a.id), {
        status, reviewedBy: auth.currentUser.uid, reviewedAt: serverTimestamp(), response: noteOf(a).trim().slice(0, 500),
        fee, feePaid: fee ? (fee === a.fee ? !!a.feePaid : false) : false,
      });
      await logActivity(status === a.status ? 'Messaged vendor' : `Marked vendor ${status}`, a.businessName, a.id);
      setNotes((n) => { const c = { ...n }; delete c[a.id]; return c; });
      setFees((n) => { const c = { ...n }; delete c[a.id]; return c; });
      toast(status === a.status ? 'Saved. The vendor sees it on the Become a vendor page.' : `${a.businessName}: ${LABEL[status].toLowerCase()}.`);
    } catch { toast('The application could not be updated.', 'error'); } finally { setBusy(null); }
  }

  async function setPaid(a: Application, paid: boolean) {
    if (!db || !auth?.currentUser) return;
    setBusy(a.id + 'paid');
    try {
      await updateDoc(doc(db, 'vendorApplications', a.id), { feePaid: paid, reviewedBy: auth.currentUser.uid, reviewedAt: serverTimestamp() });
      await logActivity(paid ? 'Vendor fee paid' : 'Vendor fee unpaid', a.businessName, `${a.fee ?? 0} rand`);
      toast(paid ? `${a.businessName}: marked as paid.` : `${a.businessName}: marked as not paid.`);
    } catch { toast('The payment could not be updated.', 'error'); } finally { setBusy(null); }
  }

  /** Deletes the application and its photos (photos first, so none are left behind). */
  async function remove(a: Application) {
    if (!db) return;
    if (!(await confirmAction({ title: `Delete ${a.businessName}’s application?`, message: 'The application and its photos are removed for good.', confirmLabel: 'Delete application', cancelLabel: 'Keep it', tone: 'danger' }))) return;
    setBusy(a.id + 'delete');
    try {
      const ids = await stallPhotoIds(db, a.id);
      await Promise.all(ids.map((n) => deleteDoc(doc(db!, 'vendorApplications', a.id, 'photos', n))));
      await deleteDoc(doc(db, 'vendorApplications', a.id));
      await logActivity('Deleted vendor application', a.businessName, a.id);
      toast('Application deleted.');
    } catch { toast('The application could not be deleted.', 'error'); } finally { setBusy(null); }
  }

  function exportCsv() {
    const head = ['Received', 'Status', 'Business', 'Contact', 'Phone', 'Email', 'Sells', 'Electricity', 'Events', 'About', 'Link', 'Message to vendor', 'Stall fee (R)', 'Fee paid', 'Payment reference'];
    const rows = (apps ?? []).map((a) => [a.createdAt ? a.createdAt.toDate().toISOString() : '', a.status, a.businessName, a.contactName, a.phone, a.email, cat(a.category), a.needsPower ? 'Yes' : 'No', a.anyEvent ? 'Any upcoming event' : a.events.map(title).join('; '), a.description, a.link, a.response ?? '', a.fee != null ? String(a.fee) : '', a.fee ? (a.feePaid ? 'Yes' : 'No') : '', vendorRef(a.id)]);
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const el = document.createElement('a');
    el.href = url; el.download = 'vendor-applications.csv'; el.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    void logActivity('Exported vendor applications', 'Vendors', `${rows.length} rows`);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="t-section">Vendors</h2>
        <button type="button" className="btn btn-outline shrink-0" onClick={exportCsv} disabled={!apps?.length}>Export CSV</button>
      </div>
      {!settings ? <Skeleton className="h-32" /> : (
        <section className="panel p-5 space-y-4" aria-labelledby="vs-title">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 id="vs-title" className="t-card">Applications</h3>
              <p className="text-sm text-ink-soft mt-1">
                {settings.open ? 'Open: vendors can apply on the Become a vendor page.' : 'Closed: the Become a vendor page says applications are closed, and nobody can send a new one.'}
              </p>
            </div>
            <StatusPill tone={settings.open ? 'done' : 'muted'} className="shrink-0">{settings.open ? 'Open' : 'Closed'}</StatusPill>
          </div>
          {canDelete ? (
            <>
              <div className="min-w-0">
                <label htmlFor="vs-note" className="field-label">Message while closed (optional)</label>
                <textarea id="vs-note" rows={2} maxLength={300} className="field" placeholder="For example: Applications for Summer Blow open on 1 March." value={noteText} onChange={(e) => setClosedNote(e.target.value)} aria-describedby="vs-note-count" />
                <CharCount id="vs-note-count" value={noteText} max={300} />
              </div>
              <div className="even-row [--even-min:12rem]">
                {settings.open
                  ? <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => setOpen(false)}>{busy === 'close' && <Spinner label="Saving" />} Close applications</button>
                  : <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => setOpen(true)}>{busy === 'open' && <Spinner label="Saving" />} Open applications</button>}
                {noteText.trim() !== settings.note.trim() && (
                  <button type="button" className="btn btn-outline" disabled={!!busy} onClick={saveNote}>{busy === 'note' && <Spinner label="Saving" />} Save message</button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-soft">Only admins can open or close applications.</p>
          )}
        </section>
      )}
      <div role="group" aria-label="Show applications" className="even-row [--even-min:7rem]" data-chips>
        {(['new', 'approved', 'declined', 'all'] as Filter[]).map((k) => (
          <button key={k} type="button" className="btn btn-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {k === 'all' ? 'All' : LABEL[k]} <span className="num">({counts[k]})</span>
          </button>
        ))}
      </div>
      {!apps && <Skeleton className="h-40" />}
      {apps && list.length === 0 && <p className="text-ink-soft">No {filter === 'all' ? '' : LABEL[filter as Application['status']].toLowerCase() + ' '}applications.</p>}
      <ul className="grid gap-4 lg:grid-cols-2 items-start">
        {list.map((a) => (
          <li key={a.id} className="panel p-5 space-y-3 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="t-card break-any">{a.businessName}</h3>
                <p className="text-sm text-ink-soft">{cat(a.category)} · {a.createdAt ? a.createdAt.toDate().toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' }) : ''}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <StatusPill tone={TONE[a.status]}>{LABEL[a.status]}</StatusPill>
                {canDelete && (
                  <button type="button" className="icon-btn icon-btn-danger -my-2 -mr-2" aria-label={`Delete application from ${a.businessName}`} title="Delete" disabled={!!busy} onClick={() => remove(a)}>
                    {busy === a.id + 'delete' ? <Spinner label="Deleting" /> : <Trash2 aria-hidden />}
                  </button>
                )}
              </div>
            </div>
            <p className="text-ink-soft whitespace-pre-line break-any">{a.description}</p>
            <StallPhotos appId={a.id} name={a.businessName} />
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              <div className="min-w-0"><dt className="text-ink-soft">Contact</dt><dd className="font-semibold break-any">{a.contactName}</dd></div>
              <div className="min-w-0"><dt className="text-ink-soft">Phone</dt><dd><a className="link break-any" href={`tel:${a.phone.replace(/[^0-9+]/g, '')}`}>{a.phone}</a></dd></div>
              <div className="min-w-0 sm:col-span-2"><dt className="text-ink-soft">Email</dt><dd><a className="link break-any" href={`mailto:${a.email}`}>{a.email}</a></dd></div>
              <div className="min-w-0"><dt className="text-ink-soft">Electricity</dt><dd className="font-semibold">{a.needsPower ? 'Needed' : 'Not needed'}</dd></div>
              <div className="min-w-0"><dt className="text-ink-soft">Events</dt><dd className="font-semibold break-any">{a.anyEvent ? 'Any upcoming event' : a.events.map(title).join(', ')}</dd></div>
              {a.link && <div className="min-w-0 sm:col-span-2"><dt className="text-ink-soft">Link</dt><dd><a className="link break-any" href={a.link} target="_blank" rel="noopener noreferrer">{a.link}</a></dd></div>}
            </dl>
            {(
              <div className="rounded-2xl bg-mist p-4 space-y-4 min-w-0">
                <p className="font-bold">Reply to the vendor</p>
                <div className="min-w-0">
                  <label htmlFor={`note-${a.id}`} className="field-label">Message (optional)</label>
                  <textarea id={`note-${a.id}`} rows={2} maxLength={500} className="field" placeholder="For example: stall 12, set-up from 10:00. Pay by EFT to … using your reference." value={noteOf(a)} onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div className="min-w-0">
                    <label htmlFor={`fee-${a.id}`} className="field-label">Stall fee in rand (optional)</label>
                    <input id={`fee-${a.id}`} inputMode="numeric" className="field num" placeholder="e.g. 1500" value={feeText(a)} onChange={(e) => setFees((n) => ({ ...n, [a.id]: e.target.value.replace(/[^0-9]/g, '').slice(0, 7) }))} aria-describedby={`fee-${a.id}-hint`} />
                  </div>
                  <p id={`fee-${a.id}-hint`} className="text-sm text-ink-soft">Charged only when you approve. Paid outside the site (EFT or cash) with reference <span className="font-mono font-semibold">{vendorRef(a.id)}</span>.</p>
                </div>
                {a.status === 'approved' && a.fee ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <StatusPill tone={a.feePaid ? 'done' : 'new'}>{randsPlain(a.fee)} · {a.feePaid ? 'Paid' : 'Not paid'}</StatusPill>
                    <button type="button" className="btn btn-outline" disabled={!!busy} onClick={() => setPaid(a, !a.feePaid)}>{busy === a.id + 'paid' && <Spinner label="Saving" />} {a.feePaid ? 'Mark as not paid' : 'Mark as paid'}</button>
                  </div>
                ) : null}
                {a.status !== 'new' && dirty(a) && (
                  <button type="button" className="btn btn-primary btn-block" disabled={!!busy} onClick={() => decide(a, a.status)}>{busy === a.id + a.status && <Spinner label="Saving" />} Save reply</button>
                )}
                <p className="text-sm text-ink-soft">
                  {a.uid
                    ? 'The vendor sees the status, message and fee on the Become a vendor page.'
                    : 'Applied without an account, so they cannot see this on the site: also let them know by phone or email.'}
                </p>
              </div>
            )}
            <div className="even-cols pt-1">
              {a.status !== 'approved' && <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => decide(a, 'approved')}>{busy === a.id + 'approved' && <Spinner label="Saving" />} Approve</button>}
              {a.status !== 'declined' && <button type="button" className="btn btn-outline" disabled={!!busy} onClick={() => decide(a, 'declined')}>{busy === a.id + 'declined' && <Spinner label="Saving" />} Decline</button>}
              {a.status !== 'new' && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => decide(a, 'new')}>Mark as new</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
