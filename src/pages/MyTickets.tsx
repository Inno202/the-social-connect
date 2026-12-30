import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { collection, doc, onSnapshot, query, updateDoc, where, type Timestamp } from 'firebase/firestore';
import { Pencil, WifiOff } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { Poster } from '../components/Poster';
import { Dialog, Skeleton, Spinner, confirmAction, toast } from '../components/ui';
import { useAuth } from '../lib/auth';
import { db } from '../lib/firebase';
import { qrDataUrl } from '../lib/qr';
import { isPast } from '../lib/eventState';
import { longDate, rands } from '../lib/format';
import type { Ticket } from '../lib/types';
import { useTitle } from '../lib/useTitle';
import { InstallOffer } from '../components/InstallOffer';
import { cancelTransfer, createTransfer, myTransfers } from '../lib/transfer';
import { admitsOf, admittedOf, guestList, packGuests, tableNote, GUEST_NAME_MAX } from '../lib/ticket';
import { whatsappLink } from '../lib/calendar';

const cacheKey = (uid: string) => `msb-tickets-${uid}`;

function toTicket(id: string, d: Record<string, unknown>): Ticket {
  const created = d.createdAt as Timestamp | null | undefined;
  return { ...(d as unknown as Ticket), id, createdAt: created?.toMillis ? created.toMillis() : Date.now() };
}

/** The signed-in person's tickets, newest first; a copy is kept on the device so they open without signal. */
export function useMyTickets(uid: string | undefined) {
  const [tickets, setTickets] = useState<Ticket[] | null>(() => {
    if (!uid) return null;
    try { const raw = localStorage.getItem(cacheKey(uid)); return raw ? (JSON.parse(raw) as Ticket[]) : null; } catch { return null; }
  });
  const [fromCache, setFromCache] = useState(false);
  useEffect(() => {
    if (!db || !uid) return;
    return onSnapshot(
      // No orderBy here, so the live database needs no extra index; sorted newest first below.
      query(collection(db, 'tickets'), where('uid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .map((d) => toTicket(d.id, d.data({ serverTimestamps: 'estimate' })))
          .sort((a, b) => (b.createdAt as number) - (a.createdAt as number) || a.id.localeCompare(b.id, undefined, { numeric: true }));
        setTickets(list);
        setFromCache(snap.metadata.fromCache);
        try { localStorage.setItem(cacheKey(uid), JSON.stringify(list)); } catch { /* storage full or blocked */ }
      },
      () => setTickets((t) => t ?? []),
    );
  }, [uid]);
  return { tickets, fromCache };
}

function Qr({ id, className, size }: { id: string; className?: string; size: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => { void qrDataUrl(id, 480).then(setSrc); }, [id]);
  return src ? <img src={src} alt="Ticket QR code" width={size} height={size} className={className} /> : <div style={{ width: size, height: size }} className={`${className} bg-mist animate-pulse`} />;
}

function statusOf(t: Ticket) {
  if (t.status === 'cancelled' && t.transferredTo) return { label: 'Sent to a friend', cls: 'bg-mist text-ink' };
  if (t.status === 'cancelled') return { label: 'Cancelled', cls: 'bg-danger text-white' };
  if (t.status === 'used') return { label: 'Used', cls: 'bg-ink-soft text-white' };
  if (isPast({ startsAt: t.eventStartsAt })) return { label: 'Past', cls: 'bg-mist text-ink' };
  // A table that has started coming in: some of its guests are in, the rest can still come.
  if (admittedOf(t) > 0) return { label: `${admittedOf(t)} of ${admitsOf(t)} in`, cls: 'bg-ink text-lime' };
  return { label: 'Valid', cls: 'bg-ink text-lime' };
}

const posterOf = (t: Ticket) => ({ poster: t.poster, title: t.eventTitle, shortTitle: 'MSB' });

/** A ticket in the list: the whole poster at its own shape (never cropped, no box around it), the details, and a small QR from 400px wide. */
function TicketCard({ t, onOpen }: { t: Ticket; onOpen: () => void }) {
  const s = statusOf(t);
  const admits = admitsOf(t);
  return (
    <li>
      <button type="button" onClick={onOpen} className="tap-card lift panel overflow-hidden flex items-start gap-3 p-3 min-h-[136px]" aria-label={`Open ticket: ${t.eventTitle}, ${[t.typeName, tableNote(t)].filter(Boolean).join(', ')}`}>
        {/* The poster whole, at its own shape (square, 4:5 or tall), with no box or padding around it. */}
        <div className="w-[92px] shrink-0 rounded-xl overflow-hidden [&>[role=img]]:aspect-square [&>[role=status]]:aspect-square" data-ticket-poster><Poster event={posterOf(t)} sizes="92px" className="h-auto!" /></div>
        <div className="flex-1 min-w-0 self-stretch py-1 flex flex-col">
          <span className="flex flex-wrap gap-1.5">
            <span className={`pill ${s.cls}`}>{s.label}</span>
            {admits > 1 && <span className="pill bg-mist text-ink num">Admits {admits}</span>}
          </span>
          <p className="font-bold mt-2 line-clamp-2 break-any">{t.eventTitle}</p>
          <p className="text-sm text-ink-soft num line-clamp-1">{longDate(t.eventStartsAt)}</p>
          <p className="text-sm line-clamp-1 mt-auto pt-1">{t.typeName}{t.seatLabel ? ` · ${t.seatLabel}` : ''}</p>
        </div>
        <div className="hidden min-[400px]:flex items-center self-stretch pr-1 shrink-0"><Qr id={t.id} size={84} className="rounded-lg" /></div>
      </button>
    </li>
  );
}

/** Send a ticket to a friend: a one-time link. When the friend claims it they get a new ticket with a new QR code,
 *  and this one is cancelled, so an old screenshot cannot be used at the gate. */
function TransferBox({ t, open, setOpen }: { t: Ticket; open: boolean; setOpen: (v: boolean) => void }) {
  const { profile } = useAuth();
  const [link, setLink] = useState<{ code: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setLink(null);
    setOpen(false);
    if (!db) return;
    void myTransfers(db, t.uid).then((list) => {
      const mine = list.find((x) => x.ticketId === t.id && x.expiresAt.toMillis() > Date.now());
      if (live && mine) { setLink({ code: mine.code, url: claimUrl(mine.code) }); setOpen(true); }
    }).catch(() => undefined);
    return () => { live = false; };
  }, [t.id, t.uid, setOpen]);

  async function make() {
    if (!db) return;
    setBusy(true);
    try {
      const code = await createTransfer(db, t, profile?.name ?? t.holderName);
      setLink({ code, url: claimUrl(code) });
    } catch { toast('The link could not be made. Try again.', 'error'); } finally { setBusy(false); }
  }
  async function cancel() {
    if (!db || !link) return;
    if (!(await confirmAction({ title: 'Cancel this link?', message: 'Your friend can no longer use it. The ticket stays yours, and you can make a new link later.', confirmLabel: 'Cancel link', cancelLabel: 'Keep link', tone: 'danger' }))) return;
    setBusy(true);
    try { await cancelTransfer(db, link.code); setLink(null); toast('Link cancelled. The ticket stays yours.'); } catch { toast('The link could not be cancelled.', 'error'); } finally { setBusy(false); }
  }
  async function copy() {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); toast('Link copied.'); } catch { toast('Select the link and copy it.', 'error'); }
  }

  if (!open) return null;

  return (
    <section className="rounded-2xl bg-mist p-4 space-y-3" aria-labelledby="transfer-title">
      <h3 id="transfer-title" className="font-bold">Send to a friend</h3>
      {!link ? (
        <>
          <p className="text-sm text-ink-soft">Your friend opens the link, signs in and gets a new ticket with a new QR code. This ticket then stops working.</p>
          <button type="button" className="btn btn-outline btn-block" disabled={busy} onClick={make}>{busy && <Spinner label="Making the link" />} Make a transfer link</button>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-soft">Send this link to one friend only. It works once and expires after 7 days. Until it is used, the ticket is still yours.</p>
          <p className="field font-mono text-sm break-all select-all" aria-label="Transfer link">{link.url}</p>
          <div className="even-row [--even-min:7rem]">
            <button type="button" className="btn btn-outline" onClick={copy}>Copy link</button>
            <a className="btn btn-outline" href={whatsappLink(`Here is your ticket for ${t.eventTitle}: ${link.url}`)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={cancel}>Cancel link</button>
          </div>
        </>
      )}
    </section>
  );
}

const claimUrl = (code: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/claim/${code}`;

/** A dialog row with a button: the label and the value stacked on the left, the button beside them (so the row is
 *  as tall as the button, which keeps the opened ticket compact on a phone). */
const ROW = 'col-span-2 min-w-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 items-center';
const ROW_BUTTON = 'col-start-2 row-start-1 row-span-2';

/** A table's guest names: shown on the ticket and its PDF, and to the door team. Optional; the owner can add or
 *  change them until the whole table is in. */
function Guests({ t, canEdit }: { t: Ticket; canEdit: boolean }) {
  const seats = admitsOf(t);
  const names = guestList(t);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setEditing(false); }, [t.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'tickets', t.id), { guests: packGuests(draft, seats) });
      toast('Guest names saved.');
      setEditing(false);
    } catch { toast('The names could not be saved. Try again.', 'error'); } finally { setSaving(false); }
  }

  return (
    <div className={ROW}>
      <dt className="text-ink-soft" id="guests-label">Guests</dt>
      {editing ? (
        <dd className="col-span-2">
          <form className="mt-1 space-y-3" onSubmit={save} aria-labelledby="guests-label">
            <p className="text-ink-soft">Optional. The names are printed on the ticket and shown to the door team.</p>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
              {Array.from({ length: seats }, (_, i) => (
                <div key={i} className="min-w-0">
                  <label htmlFor={`guest-${i}`} className="sr-only">Guest {i + 1}</label>
                  <input
                    id={`guest-${i}`}
                    className="field"
                    value={draft[i] ?? ''}
                    maxLength={GUEST_NAME_MAX}
                    autoComplete="off"
                    placeholder={`Guest ${i + 1}`}
                    autoFocus={i === 0}
                    onChange={(e) => { const next = [...draft]; next[i] = e.target.value; setDraft(next); }}
                  />
                </div>
              ))}
            </div>
            <div className="even-cols">
              <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={saving}>{saving && <Spinner label="Saving" />} Save names</button>
            </div>
          </form>
        </dd>
      ) : (
        <>
          <dd className="col-start-1 min-w-0">
            {names.length ? <span className="font-semibold break-any">{names.join(', ')}</span> : <span className="text-ink-soft">No names added</span>}
          </dd>
          {canEdit && (
            <dd className={ROW_BUTTON}>
              <button type="button" className="btn btn-outline" onClick={() => { setDraft(names); setEditing(true); }}>{names.length ? 'Change names' : 'Add names'}</button>
            </dd>
          )}
        </>
      )}
    </div>
  );
}

/** The opened ticket: a compact card that fits on a phone screen, QR big enough to scan, poster shown whole. */
function TicketDialog({ t, onClose }: { t: Ticket | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [holder, setHolder] = useState('');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => { setEditing(false); setHolder(t?.holderName ?? ''); }, [t?.id, t?.holderName]);
  useEffect(() => { setSending(false); }, [t?.id]);
  const s = t ? statusOf(t) : null;
  const canRename = !!t && t.status === 'valid' && !isPast({ startsAt: t.eventStartsAt });
  // A table that has started coming in stays with its owner: it cannot be sent on.
  const canSend = canRename && admittedOf(t) === 0;
  const admits = t ? admitsOf(t) : 1;

  return (
    <Dialog
      open={!!t}
      onClose={onClose}
      labelledBy="ticket-title"
      top
      footer={
        t && (
          <div className={canSend && !sending ? 'even-cols' : ''}>
          {canSend && !sending && (
            <button type="button" className="btn btn-outline" onClick={() => setSending(true)} aria-expanded="false">Send to a friend</button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const { downloadTicket } = await import('../lib/pdf');
                await downloadTicket(t);
                toast('Ticket downloaded.');
              } catch { toast('The PDF could not be made. Try again.', 'error'); } finally { setBusy(false); }
            }}
          >
            {busy && <Spinner label="Making the PDF" />} {canSend && !sending ? 'Download PDF' : 'Download PDF ticket'}
          </button>
          </div>
        )
      }
    >
      {t && s && (
        <div className="space-y-3">
          <div className="flex gap-3 items-start pr-10">
            <div className="w-12 shrink-0 min-h-12 rounded-lg overflow-hidden"><Poster event={posterOf(t)} sizes="48px" className="h-auto!" /></div>
            <div className="min-w-0">
              <h2 id="ticket-title" className="font-bold leading-snug break-any">{t.eventTitle}</h2>
              <p className="text-sm text-ink-soft num">{longDate(t.eventStartsAt)} <span className={`pill ${s.cls} ml-1 align-middle`}>{s.label}</span></p>
            </div>
          </div>
          <div className="flex justify-center">
            <div className="rounded-2xl bg-ink p-2.5"><Qr id={t.id} size={168} className="rounded-lg block" /></div>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <div className="min-w-0"><dt className="text-ink-soft">Ticket</dt><dd className="font-semibold break-any">{t.typeName}</dd></div>
            {admits > 1 ? (
              <div className="min-w-0"><dt className="text-ink-soft">Admits</dt><dd className="font-semibold num">{admits} people{t.seatLabel ? ` · ${t.seatLabel}` : ''}</dd></div>
            ) : (
              <div className="min-w-0"><dt className="text-ink-soft">{t.seatLabel ? 'Seat' : 'Price'}</dt><dd className="font-semibold num">{t.seatLabel || rands(t.price)}</dd></div>
            )}
            <div className={ROW}>
              <dt className="text-ink-soft">{t.seatLabel && admits === 1 ? 'Guest' : 'Holder'}</dt>
              {editing ? (
                <dd className="col-span-2">
                  <form
                    className="mt-1 space-y-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const v = holder.trim();
                      if (v.length < 2 || !db) return;
                      setSaving(true);
                      try { await updateDoc(doc(db, 'tickets', t.id), { holderName: v }); toast('Name changed.'); setEditing(false); } catch { toast('The name could not be changed.', 'error'); } finally { setSaving(false); }
                    }}
                  >
                    <label htmlFor="holder" className="sr-only">Name on this ticket</label>
                    <input id="holder" className="field" value={holder} maxLength={80} autoComplete="off" onChange={(e) => setHolder(e.target.value)} autoFocus />
                    <div className="even-cols">
                      <button type="button" className="btn btn-outline" onClick={() => { setEditing(false); setHolder(t.holderName); }}>Cancel</button>
                      <button className="btn btn-primary" disabled={saving}>{saving && <Spinner label="Saving" />} Save</button>
                    </div>
                  </form>
                </dd>
              ) : (
                <>
                  <dd className="col-start-1 min-w-0 font-semibold break-any">{t.holderName}</dd>
                  {canRename && (
                    <dd className={ROW_BUTTON}>
                      <button type="button" className="icon-btn icon-btn-ghost" onClick={() => setEditing(true)} aria-label="Change name" title="Change name"><Pencil aria-hidden /></button>
                    </dd>
                  )}
                </>
              )}
            </div>
            {admits > 1 && <Guests t={t} canEdit={canRename} />}
            <div className="col-span-2 min-w-0 flex items-baseline gap-2"><dt className="text-ink-soft">Code</dt><dd className="font-mono text-sm break-all">{t.id}</dd></div>
          </dl>
          {canSend && <TransferBox t={t} open={sending} setOpen={setSending} />}
        </div>
      )}
    </Dialog>
  );
}

export default function MyTickets() {
  useTitle('Ticket history');
  const { user, ready } = useAuth();
  const { tickets, fromCache } = useMyTickets(user?.uid);
  const [openId, setOpenId] = useState<string | null>(null);
  // Follow the live ticket, so a name change or a scan shows straight away.
  const open = tickets?.find((t) => t.id === openId) ?? null;

  if (!ready) return <div className="wrap py-10"><Skeleton className="h-60" /></div>;
  if (!user) return <Navigate to="/account?next=/tickets" replace />;

  return (
    <>
      <PageHero title="Ticket history" photo="/photos/festival-performer-waving-night" position="center 45%" />
      <div className="wrap py-12 md:py-16">
        {fromCache && tickets && tickets.length > 0 && (
          <p className="mb-4 inline-flex items-center gap-2 text-sm text-ink-soft"><WifiOff className="size-4" aria-hidden /> Showing tickets saved on this device.</p>
        )}
        {!tickets && <div className="space-y-3" role="status" aria-label="Loading tickets"><Skeleton className="h-[136px]" /><Skeleton className="h-[136px]" /></div>}
        {tickets && tickets.length === 0 && (
          <div className="panel p-8">
            <h2 className="t-card">No tickets yet</h2>
            <p className="mt-2 text-ink-soft">Tickets you get on this site appear here, with a QR code for the gate.</p>
            <Link to="/events" className="btn btn-primary mt-6">See events</Link>
          </div>
        )}
        <ul className="space-y-3">{tickets?.map((t) => <TicketCard key={t.id} t={t} onOpen={() => setOpenId(t.id)} />)}</ul>
        {tickets && tickets.length > 0 && <div className="mt-6"><InstallOffer reason="Open your tickets in one tap at the gate, even with weak signal." /></div>}
      </div>
      <TicketDialog t={open} onClose={() => setOpenId(null)} />
    </>
  );
}
