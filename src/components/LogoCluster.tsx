import { motion } from 'motion/react';
import { useMemo } from 'react';
import type { Item } from '../lib/model';
import { Logo } from './Logo';

interface Bubble {
  item: Item;
  x: number;
  y: number;
  r: number;
}

/** Packs logos as bubbles sized by monthly cost. Bubbles can be flicked around and spring back. */
export function LogoCluster({ items, weights, width = 132, height = 112 }: { items: Item[]; weights: number[]; width?: number; height?: number }) {
  const bubbles = useMemo(() => pack(items, weights, width, height), [items, weights, width, height]);
  return (
    <div className="cluster" style={{ height }}>
      {bubbles.map((b, i) => (
        <motion.div
          key={b.item.id}
          style={{ position: 'absolute', left: b.x - b.r, top: b.y - b.r, width: b.r * 2, height: b.r * 2, touchAction: 'none' }}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1, y: [0, -2.5, 0] }}
          transition={{
            scale: { type: 'spring', stiffness: 380, damping: 18, delay: 0.08 + i * 0.045 },
            opacity: { duration: 0.2, delay: 0.08 + i * 0.045 },
            y: { duration: 3.2 + (i % 3) * 0.7, repeat: Infinity, ease: 'easeInOut', delay: i * 0.3 },
          }}
          drag
          dragSnapToOrigin
          dragElastic={0.6}
          dragTransition={{ bounceStiffness: 500, bounceDamping: 14 }}
          whileDrag={{ scale: 1.15, zIndex: 5 }}
        >
          <Logo item={b.item} size={b.r * 2} className="bubble" />
        </motion.div>
      ))}
    </div>
  );
}

function pack(items: Item[], weights: number[], w: number, h: number): Bubble[] {
  if (!items.length) return [];
  const max = Math.max(...weights, 1);
  const order = items.map((item, i) => ({ item, wgt: weights[i] })).sort((a, b) => b.wgt - a.wgt).slice(0, 10);
  const n = order.length;
  const big = n <= 3 ? 30 : n <= 6 ? 26 : 23;
  const small = n <= 3 ? 22 : 13;
  const placed: Bubble[] = [];
  const cx = w / 2;
  const cy = h / 2 + 4;
  for (const { item, wgt } of order) {
    const r = small + (big - small) * Math.sqrt(wgt / max);
    let best: Bubble | null = null;
    // walk a golden-angle spiral outward and take the first spot that fits
    for (let s = 0; s < 900; s++) {
      const a = s * 2.39996;
      const d = Math.sqrt(s) * 2.2;
      const x = cx + Math.cos(a) * d * 1.25;
      const y = cy + Math.sin(a) * d * 0.85;
      if (x - r < 2 || x + r > w - 2 || y - r < 2 || y + r > h - 2) continue;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + r + 2)) {
        best = { item, x, y, r };
        break;
      }
    }
    if (best) placed.push(best);
  }
  return placed;
}
