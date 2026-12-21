import { motion, type HTMLMotionProps } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { attach, glassSupported, mountWallpaper, setWallpaperColors, type Tone } from './engine';

export type GlassProps = HTMLMotionProps<'div'> & {
  /** Corner radius in px, or 'pill' for fully rounded ends */
  radius?: number | 'pill';
  /** clear: icon buttons; regular: bars with labels; dense: sheets and toasts */
  tone?: Tone;
  /** Moves the specular highlight with the pointer */
  shine?: boolean;
  /** Button feel from iOS 26: swells and lights up under the finger */
  press?: boolean;
  as?: 'div' | 'button' | 'nav' | 'section';
};

/**
 * Liquid glass surface: bends the wallpaper behind it (see engine.ts).
 * Without WebGL2, or with Reduce Transparency on, it is a plain frosted panel.
 */
export function Glass({ radius = 24, tone = 'regular', shine = false, press = false, as = 'div', className = '', style, children, onPointerMove, onPointerDown, ...rest }: GlassProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [down, setDown] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    if (!ref.current || !cv.current) return;
    return attach(ref.current, cv.current, { tone });
  }, [tone]);

  const Comp = motion[as] as typeof motion.div;

  return (
    <Comp
      ref={ref}
      className={`glass glass-${tone} ${glassSupported ? 'glass-gl' : 'glass-fallback'} ${shine || press ? 'glass-shine' : ''} ${down ? 'glass-down' : ''} ${className}`}
      style={{ borderRadius: radius === 'pill' ? 9999 : radius, ...(style as CSSProperties) } as never}
      onPointerMove={(e) => {
        if ((shine || press) && ref.current) track(ref.current, e.clientX, e.clientY);
        onPointerMove?.(e);
      }}
      onPointerDown={(e) => {
        if (press && ref.current) track(ref.current, e.clientX, e.clientY);
        onPointerDown?.(e);
      }}
      {...(press
        ? {
            whileTap: { scale: 1.12 },
            transition: { type: 'spring', stiffness: 520, damping: 22 },
            onTapStart: () => setDown(true),
            onTap: () => setDown(false),
            onTapCancel: () => setDown(false),
          }
        : {})}
      {...rest}
    >
      {glassSupported && <canvas ref={cv} className="glass-canvas" aria-hidden />}
      {children as ReactNode}
    </Comp>
  );
}

function track(el: HTMLElement, x: number, y: number) {
  const b = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${((x - b.left) / b.width) * 100}%`);
  el.style.setProperty('--my', `${((y - b.top) / b.height) * 100}%`);
}

/** The fixed background the glass bends. Render once, behind everything. */
export function Wallpaper({ colors }: { colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => (ref.current ? mountWallpaper(ref.current) : undefined), []);
  useEffect(() => setWallpaperColors(colors), [colors]);
  return <canvas ref={ref} className="wallpaper" aria-hidden />;
}
