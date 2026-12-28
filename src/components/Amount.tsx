import { animate } from 'motion/react';
import { useEffect, useRef } from 'react';
import { moneyParts } from '../lib/money';

const hasFraction = (n: number) => Math.abs(n - Math.round(n)) > 0.004;

// Totals already shown since launch don't roll up from zero again on every visit.
const shown = new Set<string>();

/** Large money figure that rolls between values. Size steps down for long numbers so it never clips. */
export function Amount({ value, currency, className = '', max = 40 }: { value: number; currency: string; className?: string; max?: number }) {
  const wholeRef = useRef<HTMLSpanElement>(null);
  const fracRef = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const p = moneyParts(value, currency);
  const showFrac = hasFraction(value);
  const len = p.whole.length + (showFrac ? 2 : 0);
  const size = Math.min(max, len <= 6 ? 40 : len <= 8 ? 34 : len <= 10 ? 29 : 25);

  useEffect(() => {
    const id = `${value} ${currency}`;
    const from = last.current || (shown.has(id) ? value : 0);
    last.current = value;
    shown.add(id);
    if (from === value) return;
    const ctl = animate(from, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        const q = moneyParts(showFrac ? v : Math.round(v), currency);
        if (wholeRef.current) wholeRef.current.textContent = q.whole;
        if (fracRef.current) fracRef.current.textContent = showFrac ? q.decimal + q.fraction : '';
      },
    });
    return () => ctl.stop();
  }, [value, currency, showFrac]);

  return (
    <span className={`big-amount num ${className}`} style={{ fontSize: size }} aria-label={`${p.symbol}${p.whole}${showFrac ? p.decimal + p.fraction : ''}`}>
      <span className="sym">{p.symbol}</span>
      <span ref={wholeRef}>{p.whole}</span>
      <span ref={fracRef} className="frac">
        {showFrac ? p.decimal + p.fraction : ''}
      </span>
    </span>
  );
}
