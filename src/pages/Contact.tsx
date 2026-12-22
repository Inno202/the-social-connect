import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { PageHero } from '../components/Layout';
import { CharCount, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import { db, firebaseReady } from '../lib/firebase';
import { phoneDigits, useSiteContent } from '../lib/content';
import { reportError } from '../lib/errorLog';
import { useTitle } from '../lib/useTitle';

export const SUBJECTS = [
  ['tickets', 'Tickets and entry'],
  ['vendors', 'Vendors and stalls'],
  ['partners', 'Partnerships and sponsorship'],
  ['media', 'Media and press'],
  ['other', 'Something else'],
] as const;

const SOCIALS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['x', 'X'], ['youtube', 'YouTube']] as const;

export default function Contact() {
  useTitle('Contact');
  const { user, profile } = useAuth();
  const { contact, socials } = useSiteContent();
  const opened = useRef(Date.now());
  const [f, setF] = useState({ name: '', email: '', phone: '', subject: 'tickets', message: '', website: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState('');
  const name = f.name || (profile?.name ?? '');
  const email = f.email || (user?.email ?? '');
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };
  const err = (k: string) => ({ 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `${k}-err` : undefined });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailed('');
    const x: Record<string, string> = {};
    if (name.trim().length < 2) x.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) x.email = 'Enter an email address we can reply to.';
    if (f.phone.trim() && !/^[0-9 +()-]{7,20}$/.test(f.phone.trim())) x.phone = 'Use digits, spaces and + only, or leave it empty.';
    if (f.message.trim().length < 10) x.message = 'Write a little more (at least 10 characters).';
    setErrors(x);
    const first = Object.keys(x)[0];
    if (first) { document.getElementById(first)?.focus(); return; }
    // Bots fill the hidden field or send within a moment of opening the page: pretend it worked and send nothing.
    if (f.website || Date.now() - opened.current < 3000) { setSent(true); return; }
    if (!db) { setFailed('Messages are not switched on on this copy of the site.'); return; }
    setBusy(true);
    try {
      await addDoc(collection(db, 'messages'), {
        name: name.trim().slice(0, 80),
        email: email.trim(),
        phone: f.phone.trim(),
        subject: f.subject,
        message: f.message.trim().slice(0, 3000),
        handled: false,
        createdAt: serverTimestamp(),
        uid: user?.uid ?? null,
      });
      setSent(true);
      window.scrollTo(0, 0);
    } catch (er) {
      reportError('form', er, 'contact');
      setFailed('Your message could not be sent. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const social = SOCIALS.filter(([k]) => socials[k]);

  return (
    <>
      <PageHero title="Contact us" photo="/photos/festival-crowd-denim" position="center 40%" />
      <div className="wrap py-12 md:py-16 grid gap-10 lg:grid-cols-[1fr_1.4fr] items-start">
        <aside className="space-y-6 min-w-0" aria-label="Contact details">
          <p className="t-lead">Questions about tickets, stalls, partnerships or the press? Send a message and MSB Events will reply by email.</p>
          <ul className="space-y-3">
            {contact.email && <li><a className="panel p-4 flex items-center gap-3 hover:border-ink" href={`mailto:${contact.email}`}><Mail className="size-5 shrink-0" aria-hidden /><span className="break-any">{contact.email}</span></a></li>}
            {contact.phone && <li><a className="panel p-4 flex items-center gap-3 hover:border-ink" href={`tel:+${phoneDigits(contact.phone)}`}><Phone className="size-5 shrink-0" aria-hidden /><span className="num">{contact.phone}</span></a></li>}
            {contact.whatsapp && <li><a className="panel p-4 flex items-center gap-3 hover:border-ink" href={`https://wa.me/${phoneDigits(contact.whatsapp)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-5 shrink-0" aria-hidden /><span>WhatsApp <span className="num">{contact.whatsapp}</span></span></a></li>}
            {contact.address && <li className="panel p-4 flex items-center gap-3"><MapPin className="size-5 shrink-0" aria-hidden /><span className="break-any">{contact.address}</span></li>}
          </ul>
          {contact.hours && <p className="text-ink-soft"><span className="font-semibold text-ink">Office hours:</span> {contact.hours}</p>}
          {social.length > 0 && (
            <div>
              <h2 className="eyebrow text-ink-soft">Follow MSB Events</h2>
              <ul className="mt-3 even-row [--even-min:8rem]">
                {social.map(([k, l]) => <li key={k}><a href={socials[k]} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-block">{l}</a></li>)}
              </ul>
            </div>
          )}
          <p className="text-sm text-ink-soft">Selling at an event? Apply on <Link to="/vendors" className="link">Become a vendor</Link>. Ticket questions: check <Link to="/tickets" className="link">Ticket history</Link> first.</p>
        </aside>

        {sent ? (
          <div className="band p-8 sm:p-10" role="status">
            <CheckCircle2 className="size-10 text-lime" aria-hidden />
            <h2 className="t-section mt-4">Message <span className="text-lime">sent</span></h2>
            <p className="mt-3 text-white/85 prose-w">Thank you. MSB Events will reply to {email || 'you'} by email.</p>
            <Link to="/events" className="btn btn-accent mt-6">See upcoming events</Link>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="panel p-6 grid grid-cols-1 sm:grid-cols-2 gap-5 items-start" aria-labelledby="c-title">
            <h2 id="c-title" className="t-card sm:col-span-2">Send a message</h2>
            {!firebaseReady && <p className="sm:col-span-2 text-ink-soft">Messages are not switched on on this copy of the site.</p>}
            <div className="min-w-0">
              <label htmlFor="name" className="field-label">Your name</label>
              <input id="name" className="field" maxLength={80} autoComplete="name" value={name} onChange={(e) => set('name', e.target.value)} {...err('name')} />
              {errors.name && <p id="name-err" className="field-error">{errors.name}</p>}
            </div>
            <div className="min-w-0">
              <label htmlFor="email" className="field-label">Email</label>
              <input id="email" type="email" inputMode="email" className="field" maxLength={120} autoComplete="email" value={email} onChange={(e) => set('email', e.target.value)} {...err('email')} />
              {errors.email && <p id="email-err" className="field-error">{errors.email}</p>}
            </div>
            <div className="min-w-0">
              <label htmlFor="phone" className="field-label">Phone (optional)</label>
              <input id="phone" type="tel" inputMode="tel" className="field" maxLength={20} autoComplete="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} {...err('phone')} />
              {errors.phone && <p id="phone-err" className="field-error">{errors.phone}</p>}
            </div>
            <div className="min-w-0">
              <label htmlFor="subject" className="field-label">About</label>
              <select id="subject" className="field" value={f.subject} onChange={(e) => set('subject', e.target.value)}>
                {SUBJECTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2 min-w-0">
              <label htmlFor="message" className="field-label">Message</label>
              <textarea id="message" rows={6} className="field" maxLength={3000} value={f.message} onChange={(e) => set('message', e.target.value)} {...err('message')} />
              {errors.message ? <p id="message-err" className="field-error">{errors.message}</p> : <CharCount value={f.message} max={3000} />}
            </div>
            {/* Hidden from people; bots fill it in. */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="website">Website</label>
              <input id="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} />
            </div>
            <p className="sm:col-span-2 text-sm text-ink-soft">We use these details only to reply to you. See the <Link to="/privacy" className="link">Privacy</Link> page.</p>
            {failed && <p className="sm:col-span-2 field-error" role="alert">{failed}</p>}
            <button type="submit" className="btn btn-primary btn-lg sm:col-span-2" disabled={busy || !firebaseReady}>{busy && <Spinner label="Sending" />} Send message</button>
          </form>
        )}
      </div>
    </>
  );
}
