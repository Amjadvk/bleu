import { X } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { KindSeg, type AddKind } from '../components/KindSeg';
import { Logo } from '../components/Logo';
import { SWATCHES } from '../lib/catalog';
import { addDays, today } from '../lib/date';
import { paidOf } from '../lib/debts';
import { titleCase } from '../lib/logos';
import type { Debt } from '../lib/model';
import { currencySymbol, money } from '../lib/money';
import { actions, uid } from '../lib/store';
import { toast } from '../lib/toast';
import { AmountInput } from './Editor';

interface Props {
  editing?: Debt;
  currency: string;
  onDone: (id?: string) => void;
  /** Switch to adding a subscription or EMI instead */
  onKind?: (k: AddKind) => void;
}

/** Add or edit money owed to someone. */
export function DebtEditor({ editing, currency, onDone, onKind }: Props) {
  const [name, setName] = useState(editing?.name ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [reason, setReason] = useState(editing?.reason ?? '');
  const [dueOn, setDueOn] = useState(editing?.dueOn ?? '');
  const [color, setColor] = useState(editing?.color ?? '#b06bff');
  const sym = currencySymbol(currency);
  const value = Number(amount);
  const paid = editing ? paidOf(editing) : 0;

  const missing: [string, string] | null = !name.trim() ? ['Add who you owe', 'd-name'] : !(value > 0) ? ['Add the amount', 'f-amount'] : null;

  const save = () => {
    if (missing) {
      toast({ text: missing[0], tone: 'warn' });
      document.getElementById(missing[1])?.focus({ preventScroll: true });
      return;
    }
    const fields = {
      name: titleCase(name.trim()),
      amount: Math.round(value * 100) / 100,
      reason: reason.trim() || undefined,
      dueOn: dueOn || undefined,
      color,
    };
    if (editing) {
      actions.updateDebt(editing.id, fields);
      toast({ text: 'Saved' });
      onDone(editing.id);
    } else {
      const d: Debt = { id: uid(), createdAt: Date.now(), repayments: [], ...fields };
      actions.addDebt(d);
      toast({ text: `Debt to ${d.name} added` });
      onDone(d.id);
    }
  };

  return (
    <>
      <div className="sheet-head" style={{ padding: '0 0 8px', margin: '-4px -6px 0' }}>
        <div style={{ width: 88 }}>
          <button className="round-btn" aria-label="Close" onClick={() => onDone()}>
            <X size={18} />
          </button>
        </div>
        <div className="sheet-title">{editing ? 'Edit debt' : 'Add'}</div>
        <div style={{ width: 88, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="text-btn primary" aria-disabled={!!missing} onClick={save}>
            Save
          </button>
        </div>
      </div>

      {!editing && onKind && <KindSeg value="debt" onChange={(k) => k !== 'debt' && onKind(k)} />}

      <div className="form-hero">
        <motion.div key={color} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 20 }}>
          <Logo name={name || '?'} color={color} size={64} />
        </motion.div>
        <input
          id="d-name"
          className="name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Who do you owe?"
          aria-label="Who you owe"
          autoFocus={!editing}
        />
        <AmountInput value={amount} onChange={setAmount} sym={sym} />
        <div className="faint" style={{ fontSize: 13, marginTop: -4 }}>
          {paid > 0 ? `${money(paid, currency)} paid back so far` : 'The full amount you owe'}
        </div>
      </div>

      <div className="group">
        <div className="field">
          <label htmlFor="d-reason">For</label>
          <input id="d-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rent, gym fees…" />
        </div>
        <div className="field">
          <label htmlFor="d-due">Pay by</label>
          {dueOn ? (
            <>
              <input id="d-due" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
              <button className="field-clear" aria-label="Remove due date" onClick={() => setDueOn('')}>
                <X size={13} weight="bold" />
              </button>
            </>
          ) : (
            <button id="d-due" className="field-add" onClick={() => setDueOn(addDays(today(), 7))}>
              Add
            </button>
          )}
        </div>
      </div>

      <div className="form-label">Colour</div>
      <div className="swatches">
        {SWATCHES.map((c) => (
          <button key={c} className="swatch" style={{ background: c }} aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} />
        ))}
      </div>
    </>
  );
}
