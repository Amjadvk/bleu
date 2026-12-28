import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type HTMLMotionProps, type MotionValue } from 'motion/react';
import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { attach, glassSupported, mountWallpaper, setWallpaperColors, wake, type Layer, type PieceHandle, type Tone } from './engine';

/** The piece a lens inside it lies on */
export const PieceContext = createContext<PieceHandle | null>(null);

export type GlassProps = HTMLMotionProps<'div'> & {
  /** Corner radius in px, or 'pill' for fully rounded ends */
  radius?: number | 'pill';
  /** clear: icon buttons; regular: bars with labels; dense: sheets and toasts */
  tone?: Tone;
  /** page: part of the page, bends the background. float: hovers over the page and bends that too. */
  layer?: Layer;
  /** Drawn by the dock's own canvas (mountStage), which has to be behind it */
  stage?: boolean;
  /** Opacity */
  fade?: MotionValue<number>;
  /** Button feel from iOS 26: swells under the finger and stretches after it */
  press?: boolean;
  as?: 'div' | 'button' | 'nav' | 'section';
  ref?: Ref<HTMLDivElement>;
};

/**
 * Liquid glass surface: bends whatever is behind it (see engine.ts).
 * Without WebGL2, or with Reduce Transparency on, it is a plain frosted panel.
 */
export function Glass({ radius = 24, tone = 'regular', layer = 'page', stage = false, fade, press = false, as = 'div', className = '', style, children, onPointerDown, ref: outer, ...rest }: GlassProps) {
  const ref = useRef<HTMLDivElement>(null);
  // AnimatePresence hands its own ref in
  const both = useCallback((el: HTMLDivElement | null) => {
    ref.current = el;
    if (typeof outer === 'function') outer(el);
    else if (outer) outer.current = el;
  }, [outer]);
  const cv = useRef<HTMLCanvasElement>(null);
  const jelly = useJelly();
  const [piece, setPiece] = useState<PieceHandle | null>(null);

  useLayoutEffect(() => {
    if (!ref.current) return;
    const p = attach(ref.current, cv.current, { tone, layer, stage, fade: fade && (() => fade.get()) });
    setPiece(p);
    return () => p?.detach();
  }, [tone, layer, stage, fade]);

  const Comp = motion[as] as typeof motion.div;

  return (
    <Comp
      ref={both}
      className={`glass glass-${tone} ${glassSupported ? 'glass-gl' : 'glass-fallback'} ${stage && glassSupported ? 'glass-staged' : ''} ${press ? 'glass-press' : ''} ${className}`}
      style={{ borderRadius: radius === 'pill' ? 9999 : radius, ...(press ? jelly.style : null), ...(fade ? { opacity: fade } : null), ...(style as CSSProperties) } as never}
      onPointerDown={(e) => {
        if (press) jelly.grab(e.clientX, e.clientY);
        onPointerDown?.(e);
      }}
      {...(press ? { whileTap: { scale: 1.14 }, transition: { type: 'spring', stiffness: 480, damping: 17 } } : {})}
      {...rest}
    >
      {glassSupported && !stage && <canvas ref={cv} className="glass-canvas" aria-hidden />}
      <PieceContext.Provider value={piece}>{children as ReactNode}</PieceContext.Provider>
    </Comp>
  );
}

/** While held, a piece leans after the finger, longer along the pull and thinner across it, then wobbles back. */
function useJelly() {
  const still = useReducedMotion();
  const spring = { stiffness: 420, damping: 15, mass: 0.7 };
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const x = useSpring(px, spring);
  const y = useSpring(py, spring);
  const scaleX = useTransform(() => 1 + (Math.abs(x.get()) - Math.abs(y.get()) * 0.5) / 90);
  const scaleY = useTransform(() => 1 + (Math.abs(y.get()) - Math.abs(x.get()) * 0.5) / 90);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = (sx: number, sy: number) => {
    if (still) return;
    stop.current?.();
    const soft = (v: number) => (Math.sign(v) * 16 * Math.abs(v)) / (Math.abs(v) + 70);
    const move = (e: PointerEvent) => {
      px.set(soft(e.clientX - sx));
      py.set(soft(e.clientY - sy));
    };
    const end = () => {
      px.set(0);
      py.set(0);
      wake();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stop.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stop.current = end;
  };
  return { style: { x, y, scaleX, scaleY }, grab };
}

/** The fixed background the glass bends. Render once, behind everything. */
export function Wallpaper({ colors }: { colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => (ref.current ? mountWallpaper(ref.current) : undefined), []);
  useEffect(() => setWallpaperColors(colors), [colors]);
  return <canvas ref={ref} className="wallpaper" aria-hidden />;
}
