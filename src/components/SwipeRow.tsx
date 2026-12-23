import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';

const W = 88; // width of the remove panel

/**
 * A row that slides left (finger or mouse) to show a remove button behind it, like a phone's own lists. Slide past
 * halfway and it stays open; a tap anywhere else, or a slide back, closes it. Vertical scrolling is left alone.
 * The remove button is only reachable while open, so give people another way too (the cart's quantity picker has
 * Remove).
 */
export function SwipeRow({ children, removeLabel, onRemove }: { children: ReactNode; removeLabel: string; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; base: number; lock: '' | 'x' | 'y'; now: number } | null>(null);
  const slid = useRef(false);

  useEffect(() => { if (!dragging) setDx(open ? -W : 0); }, [open, dragging]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [open]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    slid.current = false;
    g.current = { x: e.clientX, y: e.clientY, base: open ? -W : 0, lock: '', now: open ? -W : 0 };
  };
  const move = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s) return;
    const mx = e.clientX - s.x, my = e.clientY - s.y;
    if (!s.lock) {
      if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
        s.lock = 'x';
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 8) { g.current = null; return; }
    }
    if (s.lock !== 'x') return;
    let v = Math.min(0, s.base + mx);
    if (v < -W) v = -W + (v + W) * 0.3; // a little give past the panel
    s.now = v;
    slid.current = true;
    setDx(v);
  };
  const up = () => {
    const s = g.current;
    g.current = null;
    if (!s || s.lock !== 'x') return;
    setDragging(false);
    setOpen(s.now < -W / 2);
    setDx(s.now < -W / 2 ? -W : 0);
  };

  return (
    <div ref={box} className="relative overflow-hidden">
      <div className="absolute inset-y-0 right-0 flex items-center justify-center bg-mist" style={{ width: W }} aria-hidden={!open}>
        <button type="button" className="icon-btn icon-btn-ghost text-danger" tabIndex={open ? 0 : -1} aria-label={removeLabel} onClick={() => { setOpen(false); onRemove(); }}>
          <Trash2 aria-hidden />
        </button>
      </div>
      <div
        className={`swipe-slide relative bg-white ${dragging ? 'dragging' : ''}`}
        style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => { if (slid.current) { e.preventDefault(); e.stopPropagation(); slid.current = false; } }}
      >
        {children}
      </div>
    </div>
  );
}
