import { motion } from 'motion/react';
import type { CSSProperties } from 'react';
import { tintOf } from '../lib/catalog';
import { debtStatus, isSettled, leftOf, paidOf } from '../lib/debts';
import type { Debt } from '../lib/model';
import { money } from '../lib/money';
import { Logo } from './Logo';

export const debtTint = (d: Debt) => ({ '--tint': tintOf(d.color) }) as CSSProperties;

export function DebtRow({ debt, currency, onOpen }: { debt: Debt; currency: string; onOpen: () => void }) {
  const st = debtStatus(debt);
  const settled = isSettled(debt);
  const paid = paidOf(debt);
  return (
    <motion.button
      layout="position"
      className={`row ${settled ? 'is-paused' : ''}`}
      style={debtTint(debt)}
      whileTap={{ scale: 0.975 }}
      onClick={onOpen}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
    >
      <Logo name={debt.name} color={debt.color} size={42} />
      <span className="row-main">
        <span className="row-name" style={{ display: 'block' }}>{debt.name}</span>
        <span className="row-sub" style={{ display: 'block' }}>
          {debt.reason && <>{debt.reason} · </>}
          <span className={st.warn ? 'ember' : undefined}>{st.text}</span>
        </span>
      </span>
      <span className="row-end">
        <span className="row-amount num" style={{ display: 'block' }}>{money(settled ? debt.amount : leftOf(debt), currency)}</span>
        <span className="row-cycle num" style={{ display: 'block' }}>
          {settled ? 'Paid back' : paid > 0 ? `of ${money(debt.amount, currency)}` : 'to pay'}
        </span>
      </span>
    </motion.button>
  );
}
