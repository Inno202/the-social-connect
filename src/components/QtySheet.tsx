import { useEffect, useRef, useState } from 'react';
import { Dialog } from './ui';

const ROW = 56; // must match .wheel-item height

/**
 * "How many?" picker for a cart line: a scrolling wheel with Remove at the top, then 1 up to `max`. The middle row
 * is the choice; Done (only once it differs from what is in the cart) applies it. Keys: arrows, Home and End.
 */
export function QtySheet({ open, name, qty, max, onClose, onDone }: {
  open: boolean; name: string; qty: number; max: number; onClose: () => void; onDone: (qty: number) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} sheet labelledBy="qty-title">
      {open && <Wheel name={name} qty={qty} max={max} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}

function Wheel({ name, qty, max, onClose, onDone }: { name: string; qty: number; max: number; onClose: () => void; onDone: (qty: number) => void }) {
  // Index 0 is Remove; index n is n tickets.
  const top = Math.max(max, qty);
  const [sel, setSel] = useState(qty);
  const list = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(0);

  useEffect(() => {
    // The dialog is shown just after this renders, so wait a frame before scrolling to the current number.
    const id = requestAnimationFrame(() => { if (list.current) list.current.scrollTop = qty * ROW; list.current?.focus(); });
    return () => cancelAnimationFrame(id);
  }, [qty]);

  const go = (i: number, smooth = true) => {
    const n = Math.max(0, Math.min(top, i));
    setSel(n);
    list.current?.scrollTo({ top: n * ROW, behavior: smooth ? 'smooth' : 'auto' });
  };
  const onScroll = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (list.current) setSel(Math.max(0, Math.min(top, Math.round(list.current.scrollTop / ROW))));
    }, 60);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const to = { ArrowUp: sel - 1, ArrowDown: sel + 1, Home: 0, End: top } as Record<string, number>;
    if (e.key in to) { e.preventDefault(); go(to[e.key]); }
    if (e.key === 'Enter' && sel !== qty) { e.preventDefault(); onDone(sel); }
  };

  return (
    <>
      <h2 id="qty-title" className="sr-only">How many {name}?</h2>
      <div className="wheel-wrap">
        <div
          ref={list}
          className="wheel"
          role="listbox"
          tabIndex={0}
          aria-labelledby="qty-title"
          aria-activedescendant={`qty-opt-${sel}`}
          onScroll={onScroll}
          onKeyDown={onKey}
        >
          <div className="wheel-pad" aria-hidden />
          {Array.from({ length: top + 1 }, (_, i) => (
            <div key={i} id={`qty-opt-${i}`} role="option" aria-selected={i === sel} className="wheel-item" onClick={() => go(i)}>
              {i === 0 ? 'Remove' : i}
            </div>
          ))}
          <div className="wheel-pad" aria-hidden />
        </div>
      </div>
      <div className="sheet-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" disabled={sel === qty} onClick={() => onDone(sel)}>Done</button>
      </div>
    </>
  );
}
