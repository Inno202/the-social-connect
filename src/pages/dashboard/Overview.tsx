import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { collection, getCountFromServer, query, Timestamp, where, type Query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth, can } from '../../lib/auth';
import { useEvents } from '../../lib/data';
import { filterEvents } from '../../lib/eventState';
import { shortDate } from '../../lib/format';

/** A number from the database, counted on the server (cheap: one read per 1,000 documents). */
function useCount(make: () => Query | null, on: boolean) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!on || !db) return;
    const q = make();
    if (!q) return;
    let live = true;
    getCountFromServer(q).then((r) => live && setN(r.data().count)).catch(() => live && setN(null));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  return n;
}

/** Dashboard home: what needs attention, the next events and shortcuts, by role. */
export default function Overview() {
  const { profile } = useAuth();
  const role = profile?.role;
  const staff = can.events(role);
  const { events } = useEvents({ includeDrafts: true });
  const upcoming = events ? filterEvents(events, 'upcoming').sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 4) : [];
  const weekAgo = Timestamp.fromMillis(Date.now() - 7 * 864e5);
  const vendors = useCount(() => (db ? query(collection(db, 'vendorApplications'), where('status', '==', 'new')) : null), can.vendors(role));
  const messages = useCount(() => (db ? query(collection(db, 'messages'), where('handled', '==', false)) : null), staff);
  const notify = useCount(() => (db ? query(collection(db, 'notify')) : null), staff);
  const drafts = useCount(() => (db ? query(collection(db, 'news'), where('status', '==', 'draft')) : null), staff);
  const errors = useCount(() => (db ? query(collection(db, 'error_log'), where('at', '>=', weekAgo)) : null), can.activity(role));

  const cards: [string, number | null, string, string][] = [];
  if (can.vendors(role)) cards.push(['New vendor applications', vendors, '/dashboard/vendors', 'Approve, decline or reply.']);
  if (staff) cards.push(['New messages', messages, '/dashboard/messages', 'From the Contact page.']);
  if (staff) cards.push(['On notify and waiting lists', notify, '/dashboard/notify', 'People waiting for tickets.']);
  if (staff) cards.push(['News drafts', drafts, '/dashboard/news', 'Not on the site yet.']);
  if (can.activity(role)) cards.push(['Site errors this week', errors, '/dashboard/errors', 'Problems visitors ran into.']);

  const shortcuts: [string, string, string, boolean][] = [
    ['/dashboard/events/new', 'Add an event', 'Dates, venue, poster, line-up and ticket releases.', staff],
    ['/dashboard/news', 'Post news', 'Line-up drops, ticket releases and updates.', staff],
    ['/dashboard/gallery', 'Add photos', 'Photos from the events, for the gallery and slideshow.', can.gallery(role)],
    ['/dashboard/content', 'Edit site content', 'Contact details, notice, partners, About and slideshow.', can.content(role)],
    ['/dashboard/reports', 'See reports', 'Tickets issued, scanned and attendee lists.', can.reports(role)],
    ['/scan', 'Open the door scanner', 'Check tickets at the gate, also without signal.', can.scan(role)],
  ];

  return (
    <div className="space-y-10">
      {cards.length > 0 && (
        <section aria-labelledby="ov-attn">
          <h2 id="ov-attn" className="t-section mb-4">Needs <span className="text-leaf">attention</span></h2>
          <ul className="grid gap-3 grid-cols-2 lg:grid-cols-5 items-stretch">
            {cards.map(([label, n, to, help]) => (
              <li key={to} className="min-w-0">
                <Link to={to} className="tap-card panel p-5 flex flex-col h-full hover:border-ink">
                  <span className="t-section num">{n ?? '–'}</span>
                  <span className="font-semibold mt-1">{label}</span>
                  <span className="text-sm text-ink-soft mt-auto pt-2">{help}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="ov-next">
        <h2 id="ov-next" className="t-section mb-4">Next <span className="text-leaf">events</span></h2>
        {upcoming.length === 0 ? <p className="text-ink-soft">No upcoming events.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
            {upcoming.map((e) => {
              const types = e.ticketTypes ?? [];
              // One ticket per table, so tickets and people differ when tables are sold.
              const sold = types.reduce((n, t) => n + t.sold, 0);
              const people = types.reduce((n, t) => n + t.sold * t.seats, 0);
              return (
                <li key={e.id} className="panel p-5 min-w-0 flex flex-col gap-1">
                  <p className="text-sm text-ink-soft num">{shortDate(e.startsAt)}</p>
                  <p className="font-bold break-any">{e.title}</p>
                  {e.sellMode === 'site' && <p className="text-sm num">{sold} {sold === 1 ? 'ticket' : 'tickets'} issued{people !== sold ? ` · ${people} people` : ''}</p>}
                  {staff && <Link to={`/dashboard/events/${e.id}`} className="link text-sm mt-auto pt-2 inline-flex min-h-[44px] items-center">Edit event</Link>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section aria-labelledby="ov-short">
        <h2 id="ov-short" className="t-section mb-4">Shortcuts</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 items-stretch">
          {shortcuts.filter((s) => s[3]).map(([to, title, text]) => (
            <li key={to} className="min-w-0">
              <Link to={to} className="tap-card panel p-5 block h-full hover:border-ink">
                <span className="font-bold flex items-center justify-between gap-2">{title} <ArrowRight className="size-5" aria-hidden /></span>
                <span className="text-sm text-ink-soft mt-1 block">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
