import { CalendarBlank, ChartPieSlice, House, Plus } from '@phosphor-icons/react';
import { motion, useMotionValue, useMotionValueEvent, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Glass } from '../glass/Glass';

export type Tab = 'overview' | 'calendar' | 'insights';

const TABS: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'overview', label: 'Overview', Icon: House },
  { id: 'calendar', label: 'Calendar', Icon: CalendarBlank },
  { id: 'insights', label: 'Insights', Icon: ChartPieSlice },
];

// How far the lens grows past the bar while pressed, in px.
const GROW_X = 18;
const GROW_Y = 22;
// How much it magnifies what's under it while pressed.
const ZOOM = 0.22;

/**
 * Tab bar with a liquid-glass lens, after iOS 26: the selection is a lens that
 * shows the tabs in their selected style. Pressing grows it into a clear,
 * magnifying bubble with coloured edges, dragging slides it between tabs, and
 * letting go settles it on the nearest one.
 */
export function Dock({ tab, onTab, onAdd }: { tab: Tab; onTab: (t: Tab) => void; onAdd: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pressed, setPressed] = useState(false);
  const idx = Math.max(0, TABS.findIndex((t) => t.id === tab));
  const slot = size.w / TABS.length;
  const center = (i: number) => slot * (i + 0.5);

  const x = useSpring(0, { stiffness: 420, damping: 34, mass: 0.9 });
  const press = useSpring(0, { stiffness: 520, damping: 28 });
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

  // Follow the selected tab, jumping into place on first layout.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (!slot || drag.current) return;
    if (!placed.current) {
      x.jump(center(idx));
      placed.current = true;
    } else x.set(center(idx));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, slot]);

  const localX = (e: ReactPointerEvent) => {
    const b = track.current!.getBoundingClientRect();
    return Math.min(size.w - slot / 2, Math.max(slot / 2, e.clientX - b.left));
  };
  const nearest = (px: number) => Math.min(TABS.length - 1, Math.max(0, Math.floor(px / slot)));

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!slot || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try {
      track.current!.setPointerCapture(e.pointerId);
    } catch {
      /* not a live pointer */
    }
    drag.current = { id: e.pointerId, startX: e.clientX, moved: false };
    setPressed(true);
    press.set(1);
    // Pressing another tab sends the lens there right away.
    const i = nearest(localX(e));
    if (i !== idx) x.set(center(i));
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 6) return;
    d.moved = true;
    x.set(localX(e));
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>, cancel = false) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setPressed(false);
    press.set(0);
    const i = cancel ? idx : nearest(localX(e));
    x.set(center(i));
    if (!cancel) {
      handledAt.current = Date.now();
      onTab(TABS[i].id);
    }
  };

  // Lens geometry: the slot at rest, a bigger bubble while pressed.
  const h = size.h;
  const lensW = useTransform(press, (p) => slot + p * (GROW_X * 2));
  const lensH = useTransform(press, (p) => h + p * GROW_Y);
  const lensLeft = useTransform(() => x.get() - lensW.get() / 2);
  const lensTop = useTransform(() => (h - lensH.get()) / 2);
  // The copy inside the lens lines up with the real row, then zooms around the lens centre.
  const rowLeft = useTransform(() => -lensLeft.get());
  const rowTop = useTransform(() => -lensTop.get());
  const rowScale = useTransform(press, (p) => 1 + p * ZOOM);
  const rowOrigin = useTransform(x, (v) => `${v}px 50%`);
  const restOpacity = useTransform(press, (p) => 1 - p);

  return (
    <div className="dock">
      <Glass
        as="nav"
        radius="pill"
       
        className="tabbar"
        aria-label="Sections"
        animate={{ scale: pressed ? 1.025 : 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 26 }}
      >
        <div
          ref={track}
          className="tab-track"
          role="tablist"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={(e) => up(e)}
          onPointerCancel={(e) => up(e, true)}
        >
          {TABS.map(({ id, label, Icon }, i) => (
            <RealTab
              key={id}
              label={label}
              Icon={Icon}
              selected={tab === id}
              x={x}
              center={center(i)}
              slot={slot}
              onKey={() => {
                // Pointer presses are handled above; this is for keyboards and screen readers.
                if (Date.now() - handledAt.current > 400) onTab(id);
              }}
            />
          ))}

          {slot > 0 && (
            // A glass piece of its own on top of the bar, as CRYSTAL nests its tab indicator.
            <Glass radius="pill" tone="clear" className="tab-lens" style={{ width: lensW, height: lensH, x: lensLeft, y: lensTop }} aria-hidden>
              <motion.div className="tab-lens-rest" style={{ opacity: restOpacity }} />
              <motion.div className="tab-lens-glass" style={{ opacity: press }} />
              <motion.div className="tab-lens-row" style={{ width: size.w, height: h, x: rowLeft, y: rowTop }}>
                <motion.div className="tab-lens-zoom" style={{ scale: rowScale, transformOrigin: rowOrigin }}>
                  {TABS.map(({ id, label, Icon }) => (
                    <div key={id} className="tab tab-on">
                      <Icon size={24} weight="fill" />
                      <span>{label}</span>
                    </div>
                  ))}
                </motion.div>
              </motion.div>
            </Glass>
          )}
        </div>
      </Glass>
      <Glass
        as="button"
        radius="pill"
        tone="clear"
       
        shine
        press
        className="fab"
        aria-label="Add"
        onClick={onAdd}
      >
        <Plus size={26} weight="regular" />
      </Glass>
    </div>
  );
}

/** A tab in the bar. It fades out as the lens passes over it, so the lens's copy shows instead. */
function RealTab({
  label,
  Icon,
  selected,
  x,
  center,
  slot,
  onKey,
}: {
  label: string;
  Icon: typeof House;
  selected: boolean;
  x: MotionValue<number>;
  center: number;
  slot: number;
  onKey: () => void;
}) {
  const fade = (v: number) => (slot ? Math.min(1, Math.max(0, (Math.abs(v - center) - slot * 0.2) / (slot * 0.45))) : 1);
  const opacity = useMotionValue(1);
  useMotionValueEvent(x, 'change', (v) => opacity.set(fade(v)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => opacity.set(fade(x.get())), [center, slot]);
  return (
    <motion.button
      role="tab"
      aria-selected={selected}
      aria-label={label}
      className="tab"
      style={{ opacity }}
      onClick={onKey}
      tabIndex={0}
    >
      <Icon size={24} weight="regular" />
      <span>{label}</span>
    </motion.button>
  );
}
