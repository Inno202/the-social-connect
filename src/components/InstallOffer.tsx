import { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';

/** Chrome and Edge offer installing the site as an app; the event is caught early (main.tsx) and kept here. */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
export function catchInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((l) => l()); });
}

const KEY = 'msb-install-dismissed';
const standalone = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);
const isIos = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

/** "Add MSB Events to your home screen": offered only where it helps (Ticket history, the door scanner), and "Not now"
 *  is remembered. On iPhone, where there is no install button, it explains the two taps. */
export function InstallOffer({ reason, tone = 'light' }: { reason: string; tone?: 'light' | 'dark' }) {
  const [, setTick] = useState(0);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try { setHidden(localStorage.getItem(KEY) === '1' || standalone()); } catch { setHidden(standalone()); }
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (hidden || (!deferred && !isIos())) return null;
  const dismiss = () => { try { localStorage.setItem(KEY, '1'); } catch { /* blocked */ } setHidden(true); };
  const box = tone === 'dark' ? 'bg-white/10 text-white' : 'bg-mist text-ink';
  return (
    <aside className={`rounded-2xl p-4 flex items-start gap-3 ${box}`} aria-label="Install the app">
      <Smartphone className="size-6 shrink-0 mt-0.5" aria-hidden />
      <div className="flex-1 min-w-0 space-y-2">
        <p className="font-bold">Add MSB Events to your home screen</p>
        <p className={`text-sm ${tone === 'dark' ? 'text-white/80' : 'text-ink-soft'}`}>
          {reason} {deferred ? '' : 'In Safari, tap Share, then Add to Home Screen.'}
        </p>
        {deferred && (
          <button
            type="button"
            className={tone === 'dark' ? 'btn btn-accent' : 'btn btn-primary'}
            onClick={async () => {
              const d = deferred;
              if (!d) return;
              await d.prompt();
              const choice = await d.userChoice.catch(() => ({ outcome: 'dismissed' }));
              deferred = null;
              if (choice.outcome === 'accepted') setHidden(true);
              setTick((n) => n + 1);
            }}
          >
            Install
          </button>
        )}
      </div>
      <button type="button" className={`icon-btn ${tone === 'dark' ? 'icon-btn-ghost-light' : 'icon-btn-ghost'} shrink-0 -mt-1 -mr-1`} aria-label="Not now" onClick={dismiss}><X aria-hidden /></button>
    </aside>
  );
}
