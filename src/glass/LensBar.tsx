import { motion, useReducedMotion, useSpring, useTransform, useVelocity, type MotionValue } from 'motion/react';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { glassSupported, wake, type Lens, type Rows } from './engine';
import { PieceContext } from './Glass';
import { capture } from './snapshot';

export interface LensOption<T extends string> {
  id: T;
  label: string;
  /** `on` is the look inside the lens */
  view: (on: boolean) => ReactNode;
}

interface Props<T extends string> {
  options: LensOption<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Class of each cell */
  cell: string;
  /** Changes when what the cells show changes */
  look?: string;
  /** How far the lens grows past its slot while held, px in all */
  growX: number;
  growY: number;
  zoom: number;
  /** Follows a drag past the ends, px */
  pull?: MotionValue<number>;
  onHold?: (held: boolean) => void;
  /** Lets the lens glide on from its last place when the bar is mounted again */
  remember?: string;
}

const lastPlace = new Map<string, number>();
/** Pictures of label rows seen before, so a bar that comes back needn't draw them again */
const album = new Map<string, { off: HTMLCanvasElement; on: HTMLCanvasElement }>();

/**
 * A row of choices with a liquid lens on the chosen one, after iOS 26. Holding
 * lifts it into a clear magnifying bubble, dragging slides it along with a
 * stretch, and letting go settles it on the nearest choice.
 *
 * The bar's glass draws the lens and all labels itself, from two pictures of
 * the row, so nothing on the page changes while it moves. Until the pictures
 * are ready the real labels show. Without WebGL the lens is an element with a
 * copy of the row in it.
 */
export function LensBar<T extends string>({ options, value, onChange, cell, look = '', growX, growY, zoom, pull, onHold, remember }: Props<T>) {
  const track = useRef<HTMLDivElement>(null);
  const plain = useRef<HTMLDivElement>(null);
  const chosen = useRef<HTMLDivElement>(null);
  const piece = useContext(PieceContext);
  const still = useReducedMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pictured, setPictured] = useState(false);
  const idx = Math.max(0, options.findIndex((o) => o.id === value));
  const slot = size.w / options.length;
  const h = size.h;
  const center = (i: number) => slot * (i + 0.5);

  const x = useSpring(0, { stiffness: 380, damping: 27, mass: 0.9 });
  const press = useSpring(0, { stiffness: 420, damping: 19 });
  const speed = useSpring(useVelocity(x), { stiffness: 500, damping: 24 });
  const drag = useRef<{ id: number; startX: number; moved: boolean } | null>(null);
  const handledAt = useRef(0);

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Follow the choice, jumping into place on first layout.
  const placed = useRef(0);
  useLayoutEffect(() => {
    if (!slot || drag.current) return;
    if (placed.current !== slot) {
      const from = remember && !placed.current ? lastPlace.get(remember) : undefined;
      x.jump(center(from ?? idx));
      placed.current = slot;
    }
    x.set(center(idx));
    if (remember) lastPlace.set(remember, idx);
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, slot]);

  // Longer along the way it moves, thinner across: a drop of liquid.
  const lensAt = (): Lens => {
    const lift = still ? 0 : Math.max(0, press.get());
    const flow = still ? 0 : Math.min(0.24, Math.abs(speed.get()) / 5200);
    return { x: x.get(), y: h / 2, w: Math.max(1, slot + lift * growX + flow * slot), h: Math.max(1, h + lift * growY - flow * h * 0.42), lift, zoom: 1 + lift * zoom };
  };
  const live = useRef(lensAt);
  useEffect(() => {
    live.current = lensAt;
  });

  const rows = useRef<Rows | undefined>(undefined);
  useEffect(() => {
    if (!piece || !slot || !track.current) return;
    const dx = track.current.offsetLeft;
    const dy = track.current.offsetTop;
    const lens = () => {
      const l = live.current();
      return { ...l, x: l.x + dx, y: l.y + dy };
    };
    const density = Math.min(3, window.devicePixelRatio || 1);
    const id = [cell, look, size.w, size.h, density, ...options.map((o) => o.label)].join('|');
    const use = (pics: { off: HTMLCanvasElement; on: HTMLCanvasElement }) => {
      rows.current = { version: (rows.current?.version ?? 0) + 1, ...pics, x: dx, y: dy, w: size.w, h: size.h };
      piece.carry(lens, rows.current);
      // after the frame that draws them, so the labels are never missing
      requestAnimationFrame(() => setPictured(true));
    };
    const known = album.get(id);
    if (known) return use(known);
    piece.carry(lens, rows.current);
    let gone = false;
    void document.fonts.ready
      .then(() => Promise.all([capture(plain.current!, density), capture(chosen.current!, density)]))
      .then(([off, on]) => {
        if (gone || !off || !on) return;
        if (album.size > 12) album.delete(album.keys().next().value!);
        album.set(id, { off, on });
        use({ off, on });
      })
      .catch(() => setPictured(false));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece, look, size.w, size.h, slot]);
  useEffect(() => () => piece?.carry(undefined), [piece]);

  const localX = (e: ReactPointerEvent) => {
    const px = e.clientX - track.current!.getBoundingClientRect().left;
    const at = Math.min(size.w - slot / 2, Math.max(slot / 2, px));
    return { at, over: px - at };
  };
  const nearest = (px: number) => Math.min(options.length - 1, Math.max(0, Math.floor(px / slot)));

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!slot || drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try {
      track.current!.setPointerCapture(e.pointerId);
    } catch {
      /* not a live pointer */
    }
    drag.current = { id: e.pointerId, startX: e.clientX, moved: false };
    onHold?.(true);
    press.set(1);
    const i = nearest(localX(e).at);
    if (i !== idx) x.set(center(i));
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 6) return;
    d.moved = true;
    const { at, over } = localX(e);
    x.set(at);
    // past the ends, the whole bar gives a little
    const extra = Math.max(0, Math.abs(over) - slot / 2);
    if (!still) pull?.set((Math.sign(over) * 14 * extra) / (extra + 60));
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>, cancel = false) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    onHold?.(false);
    press.set(0);
    pull?.set(0);
    const i = cancel ? idx : nearest(localX(e).at);
    x.set(center(i));
    wake();
    if (!cancel) {
      handledAt.current = Date.now();
      onChange(options[i].id);
    }
  };

  return (
    <div
      ref={track}
      className="lens-track"
      role="tablist"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
    >
      <div className={`lens-cells ${pictured ? 'lens-pictured' : ''}`}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={o.id === value}
            aria-label={o.label}
            className={`${cell} ${o.id === value ? 'lens-on' : ''}`}
            onClick={() => {
              // Pointer presses are handled above; this is for keyboards and screen readers.
              if (Date.now() - handledAt.current > 400) onChange(o.id);
            }}
          >
            {o.view(o.id === value)}
          </button>
        ))}
      </div>

      {glassSupported ? (
        <div className="lens-pictures" aria-hidden>
          {[false, true].map((on) => (
            <div key={String(on)} ref={on ? chosen : plain} className="lens-cells">
              {options.map((o) => (
                <div key={o.id} className={`${cell} ${on ? 'lens-on' : ''}`}>
                  {o.view(on)}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        slot > 0 && <PlainLens x={x} lift={press} slot={slot} />
      )}
    </div>
  );
}

/** The lens without WebGL: a light patch under the chosen label */
function PlainLens({ x, lift, slot }: { x: MotionValue<number>; lift: MotionValue<number>; slot: number }) {
  const left = useTransform(x, (v) => v - slot / 2);
  const scale = useTransform(lift, (l) => 1 + l * 0.08);
  return <motion.div className="lens" style={{ width: slot, x: left, scale }} aria-hidden />;
}
