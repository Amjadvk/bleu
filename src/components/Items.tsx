import { Check } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { brandByKey, tintOf } from '../lib/catalog';
import { cycleLabel, diffDays, monthYear, relative, shortDate, today } from '../lib/date';
import type { Item } from '../lib/model';
import { money } from '../lib/money';
import { isEnded, isFree, loanStats, nextDue, type Due } from '../lib/schedule';
import { Logo } from './Logo';
import type { CSSProperties } from 'react';

/** Lowercases relative words for mid-sentence use, leaves dates alone. */
const lc = (s: string) => (/^(In |Today|Tomorrow|Yesterday)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

export const tintFor = (i: Pick<Item, 'brand' | 'color'>) => tintOf(i.color, i.brand ? brandByKey.get(i.brand)?.tint : undefined);
export const tintStyle = (i: Pick<Item, 'brand' | 'color'>) => ({ '--tint': tintFor(i) }) as CSSProperties;

const tap = { scale: 0.975 };

/** "Ends today", "Ends in 3 days", "Ends 5 Jan" */
export function endsLabel(d: string) {
  const n = diffDays(d, today());
  if (n < 0) return `Ended ${shortDate(d)}`;
  return n < 14 ? `Ends ${lc(relative(d))}` : `Ends ${shortDate(d)}`;
}

export function NextCard({ due, currency, onOpen }: { due: Due; currency: string; onOpen: () => void }) {
  const n = diffDays(due.date, today());
  const soon = n <= 3;
  const i = due.item;
  return (
    <motion.button className="next-card" style={tintStyle(i)} whileTap={tap} onClick={onOpen} layout="position">
      <Logo item={i} size={40} />
      <span className="when" style={soon || due.overdue ? { color: 'var(--ember)' } : undefined}>
        {(soon || due.overdue) && <span className="dot" />}
        {due.ends ? endsLabel(due.date) : relative(due.date)}
      </span>
      <span className="name">{i.name}</span>
      <span className="sub num">
        {due.ends ? (isFree(i) ? 'Free' : money(i.amount, currency)) : money(due.amount, currency)}
        <span className="faint"> · {due.ends ? 'Last day' : i.kind === 'emi' ? `EMI ${due.index + 1}/${i.tenure}` : cycleLabel(i.cycle)}</span>
      </span>
    </motion.button>
  );
}

export function SubRow({ item, currency, onOpen }: { item: Item; currency: string; onOpen: () => void }) {
  const due = nextDue(item);
  const n = due ? diffDays(due.date, today()) : null;
  const ended = isEnded(item);
  const free = isFree(item);
  const endIn = item.endsOn ? diffDays(item.endsOn, today()) : null;
  let status = '';
  let warn = false;
  if (item.paused) status = 'Paused';
  else if (ended) status = `Ended ${shortDate(item.endsOn!)}`;
  else if (due) {
    status = n! <= 1 ? `Renews ${lc(relative(due.date))}` : n! < 14 ? `Renews in ${n} days` : `Renews ${shortDate(due.date)}`;
    warn = n! <= 3;
  } else if (item.endsOn) {
    status = endsLabel(item.endsOn);
    warn = endIn! <= 3;
  } else if (free) status = 'No end date';
  return (
    <motion.button
      layout="position"
      className={`row ${item.paused || ended ? 'is-paused' : ''}`}
      style={tintStyle(item)}
      whileTap={tap}
      onClick={onOpen}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
    >
      <Logo item={item} size={42} />
      <span className="row-main">
        <span className="row-name" style={{ display: 'block' }}>{item.name}</span>
        <span className={`row-sub ${warn ? 'ember' : ''}`} style={{ display: 'block' }}>
          {status}
        </span>
      </span>
      <span className="row-end">
        <span className="row-amount num" style={{ display: 'block' }}>{free ? 'Free' : money(item.amount, currency)}</span>
        {!free && <span className="row-cycle" style={{ display: 'block' }}>{cycleLabel(item.cycle)}</span>}
      </span>
    </motion.button>
  );
}

export function LoanCard({ item, currency, onOpen, onPay }: { item: Item; currency: string; onOpen: () => void; onPay: () => void }) {
  const s = loanStats(item);
  const due = nextDue(item);
  const n = due ? diffDays(due.date, today()) : null;
  const payable = due && n !== null && n <= 7;
  return (
    <motion.div
      layout="position"
      className="loan card"
      style={tintStyle(item)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
    >
      <motion.button whileTap={{ scale: 0.985 }} onClick={onOpen} style={{ display: 'block', width: '100%', textAlign: 'left' }}>
        <div className="loan-top">
          <Logo item={item} size={42} />
          <div className="row-main">
            <div className="row-name">{item.name}</div>
            <div className={`row-sub ${due?.overdue || (n !== null && n <= 3) ? 'ember' : ''}`}>
              {item.paused ? 'Paused' : s.left === 0 ? 'Closed' : due ? (due.overdue ? relative(due.date) : `Next ${lc(relative(due.date))}`) : ''}
            </div>
          </div>
          <div>
            <div className="loan-amount num">{money(item.amount, currency)}</div>
            <div className="row-cycle" style={{ textAlign: 'right' }}>
              {s.left} left
            </div>
          </div>
        </div>
        <div className="loan-progress">
          <div className="meter">
            <motion.span initial={{ width: 0 }} animate={{ width: `${s.progress * 100}%` }} transition={{ type: 'spring', stiffness: 120, damping: 22 }} />
          </div>
          <div className="loan-meta num">
            <span>
              {s.paid} of {s.tenure} paid
            </span>
            <span>Ends {monthYear(s.lastDate, true)}</span>
          </div>
        </div>
      </motion.button>
      {payable && !item.paused && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
          <span className="faint num" style={{ fontSize: 13 }}>
            {s.outstanding != null ? `${money(Math.round(s.outstanding), currency)} owed` : `${money(s.remainingAmount, currency)} to go`}
          </span>
          <motion.button className="pay-btn" whileTap={{ scale: 0.94 }} onClick={onPay}>
            <Check size={16} weight="bold" />
            Mark paid
          </motion.button>
        </div>
      )}
    </motion.div>
  );
}
