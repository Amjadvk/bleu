import { motion } from 'motion/react';
import { Glass } from '../glass/Glass';
import type { Kind } from '../lib/catalog';

export type AddKind = Kind | 'debt';

const LABEL: Record<AddKind, string> = { sub: 'Subscription', emi: 'EMI', debt: 'Debt' };

/** Subscription / EMI / Debt switch at the top of the Add sheet. */
export function KindSeg({ value, onChange }: { value: AddKind; onChange: (k: AddKind) => void }) {
  return (
    <Glass radius="pill" className="seg" role="tablist" style={{ marginBottom: 12 }}>
      {(['sub', 'emi', 'debt'] as const).map((k) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>
          {value === k && <motion.span layoutId="kind-pill" className="seg-pill" transition={{ type: 'spring', stiffness: 460, damping: 34 }} />}
          <span style={{ position: 'relative' }}>{LABEL[k]}</span>
        </button>
      ))}
    </Glass>
  );
}
