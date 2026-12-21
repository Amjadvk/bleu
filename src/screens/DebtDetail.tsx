import { Check, PencilSimple, Trash, X } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { debtTint } from '../components/DebtRow';
import { Logo } from '../components/Logo';
import { shortDate } from '../lib/date';
import { debtStatus, isSettled, leftOf, paidOf, settledOn } from '../lib/debts';
import type { Debt } from '../lib/model';
import { currencySymbol, money } from '../lib/money';
import { actions } from '../lib/store';
import { toast } from '../lib/toast';

interface Props {
  debt: Debt;
  currency: string;
  onClose: () => void;
  onEdit: () => void;
}

export function DebtDetail({ debt, currency, onClose, onEdit }: Props) {
  const [part, setPart] = useState(false);
  const [amt, setAmt] = useState('');
  const [confirm, setConfirm] = useState(false);
  const left = leftOf(debt);
  const paid = paidOf(debt);
  const settled = isSettled(debt);
  const st = debtStatus(debt);
  const typed = Number(amt);

  const pay = (n: number) => {
    const amount = Math.min(n, left);
    const r = actions.repay(debt.id, amount);
    if (!r) return;
    setPart(false);
    setAmt('');
    toast(
      {
        text: amount >= left ? `${debt.name} paid back in full` : `${money(amount, currency)} paid to ${debt.name}`,
        tone: 'ok',
        action: { label: 'Undo', run: () => actions.removeRepayment(debt.id, r.id) },
      },
      6000,
    );
  };

  const remove = () => {
    const gone = actions.removeDebt(debt.id);
    onClose();
    if (gone) toast({ text: `Debt to ${gone.name} deleted`, action: { label: 'Undo', run: () => actions.restoreDebt(gone) } }, 6000);
  };

  const history = [...debt.repayments].sort((a, b) => b.on.localeCompare(a.on));

  return (
    <>
      <div className="sheet-head" style={{ padding: 0, margin: '-4px -6px 0' }}>
        <button className="round-btn" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
        <div />
        <button className="text-btn" onClick={onEdit}>
          <PencilSimple size={16} />
          Edit
        </button>
      </div>

      <div className="detail-hero" style={debtTint(debt)}>
        <motion.div initial={{ scale: 0.6, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }}>
          <Logo name={debt.name} color={debt.color} size={76} />
        </motion.div>
        <div className="detail-name">{debt.name}</div>
        <div className="detail-amount num">
          {settled ? `Paid back · ${money(debt.amount, currency)}` : `${money(left, currency)} to pay`}
          {debt.reason && ` · ${debt.reason}`}
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <span>Paid back</span>
          <b className="num">
            {money(paid, currency)}
            <span className="faint"> / {money(debt.amount, currency)}</span>
          </b>
        </div>
        <div className="stat">
          <span>{settled ? 'Settled' : 'Pay by'}</span>
          <b className={st.warn ? 'ember' : undefined}>
            {settled ? (settledOn(debt) ? shortDate(settledOn(debt)!, true) : 'Yes') : debt.dueOn ? shortDate(debt.dueOn, true) : 'Any time'}
          </b>
        </div>
      </div>
      <div className="meter" style={{ marginTop: 14, height: 8, ...debtTint(debt) }}>
        <motion.span
          style={{ background: 'linear-gradient(90deg, color-mix(in oklab, var(--tint) 60%, white), #fff)' }}
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(1, paid / debt.amount) * 100}%` }}
          transition={{ type: 'spring', stiffness: 110, damping: 22 }}
        />
      </div>

      {history.length > 0 && (
        <div className="group timeline">
          {history.map((r) => (
            <div className="tl-row" key={r.id}>
              <span className="tl-mark paid" />
              <span style={{ flex: 1 }}>{shortDate(r.on, true)}</span>
              <span className="num mint" style={{ fontSize: 14 }}>
                {money(r.amount, currency)}
              </span>
              <button
                className="field-clear"
                style={{ marginLeft: 10 }}
                aria-label={`Remove payment of ${money(r.amount, currency)}`}
                onClick={() => {
                  actions.removeRepayment(debt.id, r.id);
                  toast({ text: 'Payment removed', action: { label: 'Undo', run: () => actions.updateDebt(debt.id, { repayments: debt.repayments }) } }, 6000);
                }}
              >
                <X size={13} weight="bold" />
              </button>
            </div>
          ))}
        </div>
      )}

      {part && !settled && (
        <div className="group" style={{ marginTop: 12 }}>
          <div className="field backup-input">
            <input
              aria-label="Amount paid"
              inputMode="decimal"
              placeholder={`How much? ${currencySymbol(currency)}`}
              value={amt}
              autoFocus
              onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, '').slice(0, 12))}
              onKeyDown={(e) => e.key === 'Enter' && typed > 0 && pay(typed)}
            />
            <button className="text-btn primary" disabled={!(typed > 0)} onClick={() => pay(typed)}>
              Save
            </button>
          </div>
        </div>
      )}
      {part && typed > left && <p className="hint">That's more than what's left, so it will be recorded as {money(left, currency)}.</p>}

      <div className="actions">
        {!settled && (
          <>
            <motion.button className="action primary" whileTap={{ scale: 0.97 }} onClick={() => pay(left)}>
              <Check size={18} weight="bold" />
              Paid in full · {money(left, currency)}
            </motion.button>
            {!part && (
              <button className="action" onClick={() => setPart(true)}>
                Paid part of it
              </button>
            )}
          </>
        )}
        {confirm ? (
          <motion.button className="action danger" initial={{ scale: 0.96 }} animate={{ scale: 1 }} onClick={remove}>
            <Trash size={18} />
            Confirm delete
          </motion.button>
        ) : (
          <button className="action danger" onClick={() => setConfirm(true)}>
            <Trash size={18} />
            Delete
          </button>
        )}
      </div>
    </>
  );
}
