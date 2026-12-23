import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { specialOn } from '../lib/eventState';
import type { TicketType } from '../lib/types';

/**
 * The time now, refreshed every 15 seconds and the moment the soonest special ends, so prices go back to normal on
 * screen by themselves when a special runs out.
 */
export function useNow(types: TicketType[] = []): number {
  const [now, setNow] = useState(() => Date.now());
  const next = types
    .map((t) => (t.specialEndsAt ? Date.parse(t.specialEndsAt) : NaN))
    .filter((n) => n > now)
    .sort((a, b) => a - b)[0];
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const end = next && next - Date.now() < 2 ** 31 - 1 ? setTimeout(() => setNow(Date.now()), next - Date.now() + 50) : undefined;
    return () => { clearInterval(tick); if (end) clearTimeout(end); };
  }, [next]);
  return now;
}

/** "2 days 4 h", "3 h 12 min", "12 min", "less than a minute". */
export function timeLeft(ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return 'less than a minute';
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d} ${d === 1 ? 'day' : 'days'}${h ? ` ${h} h` : ''}`;
  if (h > 0) return `${h} h${mm ? ` ${mm} min` : ''}`;
  return `${mm} min`;
}

/** "Special price · ends in 3 h 12 min" while a ticket type's special runs; nothing otherwise. */
export function SpecialNote({ type, now, className = '' }: { type: TicketType; now: number; className?: string }) {
  if (!specialOn(type, now)) return null;
  return (
    <p className={`inline-flex items-center gap-1.5 text-sm font-semibold text-leaf-deep ${className}`}>
      <Clock className="size-4 shrink-0" aria-hidden />
      <span>Special price · ends in <span className="num">{timeLeft(Date.parse(type.specialEndsAt as string) - now)}</span></span>
    </p>
  );
}
