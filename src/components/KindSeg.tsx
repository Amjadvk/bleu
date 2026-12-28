import { Glass } from '../glass/Glass';
import { LensBar, type LensOption } from '../glass/LensBar';
import type { Kind } from '../lib/catalog';

export type AddKind = Kind | 'debt';

const OPTIONS: LensOption<AddKind>[] = (
  [
    ['sub', 'Subscription'],
    ['emi', 'EMI'],
    ['debt', 'Debt'],
  ] as const
).map(([id, label]) => ({ id, label, view: () => <span>{label}</span> }));

/** Subscription / EMI / Debt switch at the top of the Add sheet. */
export function KindSeg({ value, onChange }: { value: AddKind; onChange: (k: AddKind) => void }) {
  return (
    <Glass radius="pill" layer="sheet" className="seg" style={{ marginBottom: 12 }}>
      <LensBar options={OPTIONS} value={value} onChange={onChange} cell="seg-cell" growX={16} growY={14} zoom={0.12} remember="kind" />
    </Glass>
  );
}
