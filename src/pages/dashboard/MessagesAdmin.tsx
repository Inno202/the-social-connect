import { useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, type Timestamp } from 'firebase/firestore';
import { Trash2 } from 'lucide-react';
import { auth, db } from '../../lib/firebase';
import { useAuth } from '../../lib/auth';
import { Skeleton, Spinner, confirmAction, toast } from '../../components/ui';
import { StatusPill } from '../../components/StatusPill';
import { logActivity } from '../../lib/activity';
import { phoneDigits } from '../../lib/content';
import { SUBJECTS } from '../Contact';

interface Message { id: string; name: string; email: string; phone: string; subject: string; message: string; handled: boolean; createdAt: Timestamp | null }
type Filter = 'new' | 'handled' | 'all';
const subjectLabel = (k: string) => SUBJECTS.find(([s]) => s === k)?.[1] ?? k;
const when = (t: Timestamp | null) => (t ? t.toDate().toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** Dashboard → Messages: what people sent on the Contact page. Reply by email or WhatsApp, then mark it handled. */
export default function MessagesAdmin() {
  const { profile } = useAuth();
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [filter, setFilter] = useState<Filter>('new');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, 'messages'), (s) =>
      setMsgs(s.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<Message, 'id'>) })).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))),
    () => setMsgs([]));
  }, []);
  const counts = useMemo(() => ({ new: msgs?.filter((m) => !m.handled).length ?? 0, handled: msgs?.filter((m) => m.handled).length ?? 0, all: msgs?.length ?? 0 }), [msgs]);
  const list = (msgs ?? []).filter((m) => filter === 'all' || (filter === 'new' ? !m.handled : m.handled));
  const canDelete = profile?.role === 'SUPER_ADMIN' || profile?.role === 'ADMIN';

  async function mark(m: Message, handled: boolean) {
    if (!db || !auth?.currentUser) return;
    setBusy(m.id);
    try {
      await updateDoc(doc(db, 'messages', m.id), { handled, handledBy: auth.currentUser.uid, handledAt: serverTimestamp() });
      await logActivity(handled ? 'Handled message' : 'Reopened message', subjectLabel(m.subject), m.id);
      toast(handled ? 'Marked as handled.' : 'Moved back to new.');
    } catch { toast('The message could not be updated.', 'error'); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <h2 className="t-section">Messages</h2>
      <div role="group" aria-label="Show messages" className="even-row [--even-min:7rem]" data-chips>
        {(['new', 'handled', 'all'] as Filter[]).map((k) => (
          <button key={k} type="button" className="btn btn-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {k === 'new' ? 'New' : k === 'handled' ? 'Handled' : 'All'} <span className="num">({counts[k]})</span>
          </button>
        ))}
      </div>
      {!msgs && <Skeleton className="h-40" />}
      {msgs && list.length === 0 && <p className="text-ink-soft">{filter === 'new' ? 'No new messages.' : 'No messages here.'}</p>}
      <ul className="grid gap-4 lg:grid-cols-2 items-start">
        {list.map((m) => (
          <li key={m.id} className="panel p-5 space-y-3 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="t-card break-any">{m.name}</h3>
                <p className="text-sm text-ink-soft">{subjectLabel(m.subject)} · {when(m.createdAt)}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <StatusPill tone={m.handled ? 'done' : 'new'}>{m.handled ? 'Handled' : 'New'}</StatusPill>
                {canDelete && (
                  <button type="button" className="icon-btn icon-btn-danger -my-2 -mr-2" aria-label={`Delete message from ${m.name}`} title="Delete" onClick={async () => {
                    if (!db || !(await confirmAction({ title: 'Delete this message?', message: 'It is removed for good.', confirmLabel: 'Delete message', cancelLabel: 'Keep message', tone: 'danger' }))) return;
                    try { await deleteDoc(doc(db, 'messages', m.id)); await logActivity('Deleted message', subjectLabel(m.subject), m.id); toast('Message deleted.'); } catch { toast('The message could not be deleted.', 'error'); }
                  }}><Trash2 aria-hidden /></button>
                )}
              </div>
            </div>
            <p className="whitespace-pre-line break-any">{m.message}</p>
            <dl className="grid sm:grid-cols-2 gap-2 text-sm">
              <div className="min-w-0"><dt className="text-ink-soft">Email</dt><dd><a className="link break-any" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${subjectLabel(m.subject)} (MSB Events)`)}`}>{m.email}</a></dd></div>
              {m.phone && <div className="min-w-0"><dt className="text-ink-soft">Phone</dt><dd><a className="link" href={`tel:+${phoneDigits(m.phone)}`}>{m.phone}</a> · <a className="link" href={`https://wa.me/${phoneDigits(m.phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></dd></div>}
            </dl>
            <div className="even-cols pt-1">
              <a className="btn btn-primary" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${subjectLabel(m.subject)} (MSB Events)`)}`}>Reply by email</a>
              <button type="button" className="btn btn-outline" disabled={busy === m.id} onClick={() => mark(m, !m.handled)}>{busy === m.id && <Spinner label="Saving" />} {m.handled ? 'Mark as new' : 'Mark as handled'}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
