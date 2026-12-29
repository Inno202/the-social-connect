import type { ReactNode } from 'react';

/**
 * One set of status colours for every dashboard list, so the same kind of state always looks the same:
 * - new: needs someone's attention (a new message, a new vendor application, a fee not paid yet)
 * - done: live or dealt with (published, approved, handled, paid)
 * - muted: set aside (draft, past, declined)
 * - danger: cancelled
 */
export type StatusTone = 'new' | 'done' | 'muted' | 'danger';
const TONE: Record<StatusTone, string> = {
  new: 'bg-ink text-lime',
  done: 'bg-ok text-white',
  muted: 'bg-mist text-ink',
  danger: 'bg-danger text-white',
};

export function StatusPill({ tone, children, className = '' }: { tone: StatusTone; children: ReactNode; className?: string }) {
  return <span className={`pill ${TONE[tone]} ${className}`}>{children}</span>;
}
