import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { collection, doc, onSnapshot, query, where, writeBatch, type Timestamp } from 'firebase/firestore';
import { ChevronRight, EyeOff, Search, WifiOff } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { Poster } from '../components/Poster';
import { Dialog, Skeleton, Spinner, confirmAction, toast } from '../components/ui';
import { useAuth } from '../lib/auth';
import { db } from '../lib/firebase';
import { qrDataUrl } from '../lib/qr';
import { isPast } from '../lib/eventState';
import { dayMonth, longDate, rands } from '../lib/format';
import type { Ticket } from '../lib/types';
import { useTitle } from '../lib/useTitle';
import { InstallOffer } from '../components/InstallOffer';
import { cancelTransfer, createTransfer, myTransfers } from '../lib/transfer';
import { admitsOf, admittedOf, tableNote } from '../lib/ticket';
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
      <button type="button" onClick={onOpen} className="group tap-card lift panel overflow-hidden flex items-start gap-3 p-3 pr-2 min-h-[136px]" aria-label={`Open ticket: ${t.eventTitle}, ${[t.typeName, tableNote(t)].filter(Boolean).join(', ')}`}>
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
        <div className="hidden min-[400px]:flex items-center self-stretch shrink-0"><Qr id={t.id} size={84} className="rounded-lg" /></div>
        {/* Shows the card opens (owner's request: people did not know they could tap it). */}
        <ChevronRight className="self-center shrink-0 size-6 text-ink-soft transition-transform group-hover:translate-x-0.5" aria-hidden data-open-arrow />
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

/** "Mon 1 Feb 2027": short enough for half the ticket card. */
function whenOf(iso: string) {
  const d = dayMonth(iso);
  return `${d.weekday} ${d.day} ${d.monthShort} ${d.year}`;
}

/** The opened ticket, laid out like a ticket stub (owner's pick of four layouts): a dark top with the poster, status
 *  and event, a torn-ticket edge, then the QR with its code and a 2 x 2 grid (ticket, price, holder, when). */
function TicketDialog({ t, onClose, onHide }: { t: Ticket | null; onClose: () => void; onHide: (t: Ticket, hide: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const band = useRef<HTMLDivElement>(null);
  useEffect(() => { setSending(false); }, [t?.id]);
  // The torn-ticket notches are real holes in the card at the foot of the dark top, which grows with the title.
  useEffect(() => {
    const el = band.current;
    const card = el?.closest('dialog');
    if (!el || !card) return;
    const place = () => card.style.setProperty('--notch-y', `${el.offsetTop + el.offsetHeight}px`);
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [t?.id]);
  const s = t ? statusOf(t) : null;
  const upcoming = !!t && t.status === 'valid' && !isPast({ startsAt: t.eventStartsAt });
  // A table that has started coming in stays with its owner: it cannot be sent on.
  const canSend = upcoming && admittedOf(t) === 0;
  const admits = t ? admitsOf(t) : 1;

  return (
    <Dialog
      open={!!t}
      onClose={onClose}
      labelledBy="ticket-title"
      top
      className="dialog-stub"
      footer={
        t && (
          <div className={(canSend && !sending) || !upcoming || t.hidden ? 'even-cols' : ''}>
          {(!upcoming || t.hidden) && (
            <button type="button" className="btn btn-outline" onClick={() => void onHide(t, !t.hidden)}>{t.hidden ? 'Show in list' : 'Hide from list'}</button>
          )}
          {canSend && !sending && !t.hidden && (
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
            {busy && <Spinner label="Making the PDF" />} {(canSend && !sending) || !upcoming || t.hidden ? 'Download PDF' : 'Download PDF ticket'}
          </button>
          </div>
        )
      }
    >
      {t && s && (
        <div>
          <div ref={band} className="-mx-5 -mt-4 bg-ink text-white px-5 pt-4 pb-4 flex gap-3 items-center" data-ticket-stub>
            <div className="w-12 shrink-0 rounded-lg overflow-hidden [&>[role=img]]:aspect-square [&>[role=status]]:aspect-square"><Poster event={posterOf(t)} sizes="48px" className="h-auto!" /></div>
            <div className="min-w-0 pr-9">
              <span className={`pill ${s.label === 'Valid' ? 'bg-lime text-ink' : s.cls}`}>{s.label}</span>
              <h2 id="ticket-title" className="font-bold text-lg leading-snug mt-1 break-any">{t.eventTitle}</h2>
            </div>
          </div>
          <div className="pt-4 flex flex-col items-center">
            <div className="rounded-2xl bg-ink p-2"><Qr id={t.id} size={140} className="rounded-lg block" /></div>
            <dl className="mt-1 max-w-full"><dt className="sr-only">Code</dt><dd className="font-mono text-sm text-ink-soft break-all text-center">{t.id}</dd></dl>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
            <div className="min-w-0"><dt className="text-sm text-ink-soft">Ticket</dt><dd className="font-semibold break-any">{t.typeName}</dd></div>
            {admits > 1 ? (
              <div className="min-w-0"><dt className="text-sm text-ink-soft">Admits</dt><dd className="font-semibold num">{admits} people{t.seatLabel ? ` · ${t.seatLabel}` : ''}</dd></div>
            ) : (
              <div className="min-w-0"><dt className="text-sm text-ink-soft">{t.seatLabel ? 'Seat' : 'Price'}</dt><dd className="font-semibold num">{t.seatLabel || rands(t.price)}</dd></div>
            )}
            <div className="min-w-0"><dt className="text-sm text-ink-soft">{t.seatLabel && admits === 1 ? 'Guest' : 'Holder'}</dt><dd className="font-semibold break-any">{t.holderName}</dd></div>
            <div className="min-w-0"><dt className="text-sm text-ink-soft">When</dt><dd className="font-semibold num">{whenOf(t.eventStartsAt)}</dd></div>
          </dl>
          {canSend && <div className="mt-3"><TransferBox t={t} open={sending} setOpen={setSending} /></div>}
        </div>
      )}
    </Dialog>
  );
}

type Show = 'upcoming' | 'past' | 'all' | 'hidden';
/** Upcoming: still to be used at an event that has not happened. Past: used, sent on, cancelled or the event is over. */
const isUpcoming = (t: Ticket) => t.status === 'valid' && !isPast({ startsAt: t.eventStartsAt });

export default function MyTickets() {
  useTitle('Ticket history');
  const { user, ready } = useAuth();
  const { tickets, fromCache } = useMyTickets(user?.uid);
  const [openId, setOpenId] = useState<string | null>(null);
  const [show, setShow] = useState<Show | null>(null);
  const [find, setFind] = useState('');
  // Follow the live ticket, so a scan shows straight away.
  const open = tickets?.find((t) => t.id === openId) ?? null;
  const counts = useMemo(() => {
    const shown = (tickets ?? []).filter((t) => !t.hidden);
    const up = shown.filter(isUpcoming).length;
    return { upcoming: up, past: shown.length - up, all: shown.length, hidden: (tickets?.length ?? 0) - shown.length };
  }, [tickets]);
  // Start on Upcoming when there is anything to go to, otherwise on everything.
  const tab: Show = show === 'hidden' && !counts.hidden ? 'all' : show ?? (counts.upcoming ? 'upcoming' : 'all');
  const q = find.trim().toLowerCase();
  const list = (tickets ?? []).filter((t) => (tab === 'hidden' ? !!t.hidden : !t.hidden && (tab === 'all' || (tab === 'upcoming') === isUpcoming(t)))
    && (!q || `${t.eventTitle} ${t.typeName} ${t.holderName}`.toLowerCase().includes(q)));

  /** Hide tickets from (or bring them back to) this list. They keep working at the gate. */
  async function setHidden(list: Ticket[], hide: boolean) {
    if (!db || !list.length) return;
    try {
      const batch = writeBatch(db);
      list.forEach((t) => batch.update(doc(db!, 'tickets', t.id), { hidden: hide }));
      await batch.commit();
      toast(hide ? `${list.length === 1 ? 'Ticket' : `${list.length} tickets`} hidden. Find ${list.length === 1 ? 'it' : 'them'} under Hidden.` : 'Back in your list.');
      setOpenId(null);
    } catch { toast(hide ? 'The ticket could not be hidden. Try again.' : 'The ticket could not be shown again. Try again.', 'error'); }
  }
  const pastShown = (tickets ?? []).filter((t) => !t.hidden && !isUpcoming(t));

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
        {tickets && tickets.length > 0 && (
          <div className="mb-5 space-y-3">
            <div role="group" aria-label="Show tickets" className="even-row [--even-min:7rem]" data-chips>
              {([['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All'], ['hidden', 'Hidden']] as const).filter(([k]) => k !== 'hidden' || counts.hidden > 0).map(([k, label]) => (
                <button key={k} type="button" className="btn btn-chip" aria-pressed={tab === k} onClick={() => setShow(k)}>{label} <span className="num">({counts[k]})</span></button>
              ))}
            </div>
            {tab === 'past' && pastShown.length > 0 && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={async () => {
                  if (await confirmAction({ title: 'Hide all past tickets?', message: `${pastShown.length} ${pastShown.length === 1 ? 'ticket' : 'tickets'} will move to Hidden. You can show them again at any time.`, confirmLabel: 'Hide them', tone: 'normal' })) await setHidden(pastShown, true);
                }}
              ><EyeOff className="size-5" aria-hidden /> Hide all past tickets</button>
            )}
            {tab === 'hidden' && <p className="text-sm text-ink-soft">Hidden tickets stay in your account. Open one to show it in your list again.</p>}
            {tickets.length > 3 && (
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-ink-soft pointer-events-none" aria-hidden />
                <label htmlFor="find-ticket" className="sr-only">Search your tickets</label>
                <input id="find-ticket" type="search" className="field pl-11" placeholder="Search by event or ticket" value={find} onChange={(e) => setFind(e.target.value)} autoComplete="off" />
              </div>
            )}
          </div>
        )}
        {tickets && tickets.length > 0 && list.length === 0 && (
          <div className="panel p-6">
            <p className="font-semibold">{q ? 'No tickets match that search.' : tab === 'upcoming' ? 'No upcoming tickets.' : tab === 'hidden' ? 'No hidden tickets.' : 'No past tickets yet.'}</p>
            <p className="mt-1 text-ink-soft">{q ? 'Try another word, or clear the search.' : tab === 'upcoming' ? 'Tickets for events still to come show here.' : 'Used tickets and tickets for events that are over show here.'}</p>
            {q ? <button type="button" className="btn btn-outline mt-4" onClick={() => setFind('')}>Clear search</button>
              : tab === 'upcoming' && <Link to="/events" className="btn btn-primary mt-4">See events</Link>}
          </div>
        )}
        <ul className="space-y-3">{list.map((t) => <TicketCard key={t.id} t={t} onOpen={() => setOpenId(t.id)} />)}</ul>
        {tickets && tickets.length > 0 && <div className="mt-6"><InstallOffer reason="Open your tickets in one tap at the gate, even with weak signal." /></div>}
      </div>
      <TicketDialog t={open} onClose={() => setOpenId(null)} onHide={(t, hide) => setHidden([t], hide)} />
    </>
  );
}
