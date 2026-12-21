import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, type Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ERROR_KINDS, reportError, type ErrorKind } from '../../lib/errorLog';
import { Skeleton, toast } from '../../components/ui';

interface Entry { id: string; at: Timestamp | null; kind: ErrorKind; code: string; message: string; page: string; browser: string; release: string; uid: string }
const when = (t: Timestamp | null) => (t ? t.toDate().toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** Dashboard → Site errors (super admins): problems visitors ran into, newest first, so they can be fixed early. */
export default function SiteErrors() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [kind, setKind] = useState<'all' | ErrorKind>('all');
  useEffect(() => {
    if (!db) return;
    return onSnapshot(query(collection(db, 'error_log'), orderBy('at', 'desc'), limit(200)), (s) =>
      setRows(s.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<Entry, 'id'>) }))),
    () => setRows([]));
  }, []);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    (rows ?? []).forEach((r) => { m[r.kind] = (m[r.kind] ?? 0) + 1; });
    return m;
  }, [rows]);
  const list = (rows ?? []).filter((r) => kind === 'all' || r.kind === kind);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="t-section">Site errors</h2>
          <p className="text-ink-soft mt-1 prose-w">Problems people ran into on the site, newest first (the last 200). No names, emails or form contents are kept.</p>
        </div>
        <button type="button" className="btn btn-outline shrink-0" onClick={() => { reportError('page', { code: 'test', message: 'Test report from the dashboard' }); toast('Test report sent. It appears below in a moment.'); }}>Send a test report</button>
      </div>
      <div role="group" aria-label="Show errors" className="even-row [--even-min:8rem]" data-chips>
        <button type="button" className="btn btn-chip" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>All <span className="num">({rows?.length ?? 0})</span></button>
        {(Object.keys(ERROR_KINDS) as ErrorKind[]).filter((k) => counts[k]).map((k) => (
          <button key={k} type="button" className="btn btn-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{ERROR_KINDS[k]} <span className="num">({counts[k]})</span></button>
        ))}
      </div>
      {!rows && <Skeleton className="h-40" />}
      {rows && list.length === 0 && <p className="text-ink-soft">No errors reported. Good news.</p>}
      <ul className="space-y-3">
        {list.map((r) => (
          <li key={r.id} className="panel p-4 space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill bg-ink text-lime">{ERROR_KINDS[r.kind] ?? r.kind}</span>
              <span className="font-mono text-sm break-all">{r.code}</span>
              <span className="text-sm text-ink-soft ml-auto num">{when(r.at)}</span>
            </div>
            {r.message && <p className="text-sm break-any">{r.message}</p>}
            <p className="text-sm text-ink-soft break-any">{r.page} · {r.browser} · release {r.release}{r.uid ? ' · signed in' : ''}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
