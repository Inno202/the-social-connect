import { Link, useNavigate } from 'react-router-dom';
import { Copy, Eye, Pencil, Trash2, XCircle } from 'lucide-react';
import { StatusPill } from '../../components/StatusPill';
import { useState } from 'react';
import { useEvents, useGallery, BUILT_IN_EVENTS, STATIC_GALLERY } from '../../lib/data';
import { isPast } from '../../lib/eventState';
import { shortDate } from '../../lib/format';
import { Poster } from '../../components/Poster';
import { Skeleton, Spinner, confirmAction, toast } from '../../components/ui';
import { deleteEvent, duplicateEvent, importBuiltIn, setEventStatus } from './adminData';

const SELL: Record<string, string> = { site: 'Sold here', external: 'Outside link', none: 'Not on sale' };

export default function EventsAdmin() {
  const { events, loading } = useEvents({ includeDrafts: true });
  const nav = useNavigate();
  const list = [...(events ?? [])].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const [importing, setImporting] = useState(false);
  const gallery = useGallery();
  // Offered only to a database with no events or no photos yet (first setup): events and photos deleted on purpose
  // are not offered back.
  const missing = events && events.length === 0 ? BUILT_IN_EVENTS.length : 0;
  const missingPhotos = gallery && gallery.length === 0 ? STATIC_GALLERY.length : 0;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  return (
    <div>
      <div className="flex items-center justify-between gap-4 mb-6">
        <h2 className="t-section">Events</h2>
        <Link to="new" className="btn btn-primary shrink-0">New event</Link>
      </div>
      {loading && <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {!loading && (missing > 0 || missingPhotos > 0) && (
        <div className="panel p-6 mb-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold">{missing && missingPhotos ? 'The live database is empty' : `${[missing && plural(missing, 'MSB event'), missingPhotos && plural(missingPhotos, 'gallery photo')].filter(Boolean).join(' and ')} not loaded yet`}</h3>
            <p className="text-sm text-ink-soft">Load the MSB events (with their ticket types), the posters and the event photos into the gallery. Anything already there is left as it is.</p>
          </div>
          <button
            type="button"
            className="btn btn-primary shrink-0"
            disabled={importing}
            onClick={async () => {
              setImporting(true);
              try { const r = await importBuiltIn(); toast(`Loaded ${r.events} events and ${r.photos} gallery photos.`); } catch { toast('The content could not be loaded. Check that the database rules are published and your role is admin.', 'error'); } finally { setImporting(false); }
            }}
          >
            {importing && <Spinner label="Loading events" />} Load MSB events
          </button>
        </div>
      )}
      <ul className="space-y-3">
        {list.map((e) => {
          const past = isPast(e);
          return (
            <li key={e.id} className="panel p-3 sm:p-4 grid grid-cols-[4rem_minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 sm:gap-4">
              <div className="size-16 rounded-2xl overflow-hidden bg-mist shrink-0"><Poster event={e} sizes="64px" /></div>
              <div className="flex-1 min-w-0">
                <p className="font-bold line-clamp-2 break-any">{e.title}</p>
                <p className="text-sm text-ink-soft num">{shortDate(e.startsAt)} · {SELL[e.sellMode]}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {e.status === 'published' && <StatusPill tone="done">Published</StatusPill>}
                  {e.status === 'draft' && <StatusPill tone="muted">Draft</StatusPill>}
                  {e.status === 'cancelled' && <StatusPill tone="danger">Cancelled</StatusPill>}
                  {past && <StatusPill tone="muted">Past</StatusPill>}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-1 -mb-1 sm:mb-0">
                {e.status === 'draft' && <span className="icon-gap" aria-hidden />}
                {e.status !== 'draft' && <Link to={`/events/${e.id}`} className="icon-btn icon-btn-ghost" aria-label={`View ${e.title} on the site`} title="View on the site"><Eye aria-hidden /></Link>}
                <Link to={e.id} className="icon-btn icon-btn-ghost" aria-label={`Edit ${e.title}`} title="Edit"><Pencil aria-hidden /></Link>
                <button
                  type="button"
                  className="icon-btn icon-btn-ghost"
                  aria-label={`Duplicate ${e.title}`}
                  title="Duplicate"
                  onClick={async () => {
                    try { const id = await duplicateEvent(e); toast('Event duplicated as a draft.'); nav(id); } catch { toast('The event could not be duplicated.', 'error'); }
                  }}
                >
                  <Copy aria-hidden />
                </button>
                {e.status !== 'cancelled' && !past && (
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    aria-label={`Cancel ${e.title}`}
                    title="Cancel event"
                    onClick={async () => {
                      const ok = await confirmAction({ title: `Cancel ${e.shortTitle}?`, message: 'The event page will show it as cancelled and its tickets can no longer be scanned in.', confirmLabel: 'Cancel event', cancelLabel: 'Keep event', tone: 'danger' });
                      if (!ok) return;
                      try { await setEventStatus(e, 'cancelled'); toast('Event cancelled.'); } catch { toast('The event could not be cancelled.', 'error'); }
                    }}
                  >
                    <XCircle aria-hidden />
                  </button>
                )}
                {(e.status === 'cancelled' || past) && <span className="icon-gap" aria-hidden />}
                <button
                  type="button"
                  className="icon-btn icon-btn-danger"
                  aria-label={`Delete ${e.title}`}
                  title="Delete"
                  onClick={async () => {
                    const ok = await confirmAction({ title: `Delete ${e.shortTitle || e.title}?`, message: 'The event, its ticket types and promo codes are removed from the site for good. An event that has sold or given out tickets cannot be deleted: cancel it instead.', confirmLabel: 'Delete event', cancelLabel: 'Keep event', tone: 'danger' });
                    if (!ok) return;
                    try {
                      const r = await deleteEvent(e);
                      if (r === 'has-tickets') toast(`${e.shortTitle || e.title} has tickets sold or given out, so it cannot be deleted. Cancel it instead.`, 'error');
                      else toast('Event deleted.');
                    } catch { toast('The event could not be deleted. Check that the latest database rules are published.', 'error'); }
                  }}
                >
                  <Trash2 aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
