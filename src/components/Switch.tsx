import { motion, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const TRAVEL = 20;

/** iOS 26 switch: the knob lifts into a clear drop of glass while held, and can be dragged across. */
export function Switch({ id, on, onChange, disabled }: { id: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const still = useReducedMotion();
  const x = useSpring(on ? TRAVEL : 0, { stiffness: 520, damping: 28 });
  const lift = useSpring(0, { stiffness: 460, damping: 18 });
  const scaleX = useTransform(lift, (l) => 1 + l * 0.36);
  const scaleY = useTransform(lift, (l) => 1 + l * 0.5);
  const solid = useTransform(lift, [0, 1], [1, 0]);
  const drag = useRef<{ id: number; from: number; moved: boolean } | null>(null);
  const swallow = useRef(false);

  useEffect(() => x.set(on ? TRAVEL : 0), [on, x]);

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* not a live pointer */
    }
    drag.current = { id: e.pointerId, from: e.clientX, moved: false };
    swallow.current = false;
    if (!still) lift.set(1);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const by = e.clientX - d.from;
    if (Math.abs(by) > 4) d.moved = true;
    if (d.moved) x.set(Math.min(TRAVEL + 2, Math.max(-2, (on ? TRAVEL : 0) + by)));
  };
  const end = (e: ReactPointerEvent, cancel = false) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    lift.set(0);
    // a plain tap goes on to onClick
    if (!d.moved && !cancel) return;
    const by = e.clientX - d.from;
    // a finger that slid a little still meant to tap
    const next = cancel ? on : Math.abs(by) < 10 ? !on : (on ? TRAVEL : 0) + by > TRAVEL / 2;
    swallow.current = !cancel;
    x.set(next ? TRAVEL : 0);
    if (next !== on) onChange(next);
  };

  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={on}
      className="switch"
      disabled={disabled}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => end(e)}
      onPointerCancel={(e) => end(e, true)}
      onClick={() => {
        if (swallow.current) swallow.current = false;
        else onChange(!on);
      }}
    >
      <motion.span className="switch-knob" style={{ x, scaleX, scaleY }}>
        <motion.span className="switch-solid" style={{ opacity: solid }} />
      </motion.span>
    </button>
  );
}
