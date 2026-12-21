import { ArrowCounterClockwise, Check, Pause, PencilSimple, Play, Trash, X } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { tintStyle } from '../components/Items';
import { Logo } from '../components/Logo';
import { cycleLabel, diffDays, perMonth, monthName, monthYear, relative, shortDate, today } from '../lib/date';
import type { Item } from '../lib/model';
import { compact, money } from '../lib/money';
import { dateOf, isEmi, isEnded, isFree, loanStats, nextDue } from '../lib/schedule';
import { actions } from '../lib/store';
import { toast } from '../lib/toast';

interface Props {
  item: Item;
  currency: string;
  onClose: () => void;
  onEdit: () => void;
  onPay: (id: string) => void;
}

export function Detail({ item, currency, onClose, onEdit, onPay }: Props) {
  const [confirm, setConfirm] = useState(false);
  const emi = isEmi(item);
  const due = nextDue(item);

  const remove = () => {
    const gone = actions.remove(item.id);
    onClose();
    if (gone) toast({ text: `${gone.name} deleted`, action: { label: 'Undo', run: () => actions.restore(gone) } }, 6000);
  };

  const togglePause = () => {
    actions.togglePause(item.id);
    toast({ text: item.paused ? `${item.name} resumed` : `${item.name} paused` });
  };

  return (
    <>
      <div className="sheet-head" style={{ padding: '0 0 0', margin: '-4px -6px 0' }}>
        <button className="round-btn" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
        <div />
        <button className="text-btn" onClick={onEdit}>
          <PencilSimple size={16} />
          Edit
        </button>
      </div>

      <div className="detail-hero" style={tintStyle(item)}>
        <motion.div initial={{ scale: 0.6, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }}>
          <Logo item={item} size={76} />
        </motion.div>
        <div className="detail-name">{item.name}</div>
        <div className="detail-amount num">
          {isFree(item) ? 'Free' : `${money(item.amount, currency)} · ${emi ? (item.noCost ? 'No-cost EMI' : 'Monthly EMI') : cycleLabel(item.cycle)}`}
          {item.paused && ' · Paused'}
          {isEnded(item) && ' · Ended'}
        </div>
      </div>

      {emi ? <LoanBody item={item} currency={currency} /> : <SubBody item={item} currency={currency} />}

      {item.note && (
        <div className="group" style={{ marginTop: 12 }}>
          <div className="field">
            <span className="field-label muted">{item.note}</span>
          </div>
        </div>
      )}

      <div className="actions">
        {emi && due && !item.paused && (
          <motion.button className="action primary" whileTap={{ scale: 0.97 }} onClick={() => onPay(item.id)}>
            <Check size={18} weight="bold" />
            Mark {monthName(due.date)} paid
          </motion.button>
        )}
        {emi && (item.payments?.length ?? 0) > 0 && (
          <button
            className="action"
            onClick={() => {
              actions.undoPayment(item.id);
              toast({ text: 'Last payment removed' });
            }}
          >
            <ArrowCounterClockwise size={18} />
            Undo last payment
          </button>
        )}
        <div className="action-row">
          <button className="action" onClick={togglePause}>
            {item.paused ? <Play size={18} /> : <Pause size={18} />}
            {item.paused ? 'Resume' : 'Pause'}
          </button>
          {confirm ? (
            <motion.button className="action danger" initial={{ scale: 0.96 }} animate={{ scale: 1 }} onClick={remove}>
              <Trash size={18} />
              Confirm
            </motion.button>
          ) : (
            <button className="action danger" onClick={() => setConfirm(true)}>
              <Trash size={18} />
              Delete
            </button>
          )}
        </div>
      </div>
    </>
  );
}

function SubBody({ item, currency }: { item: Item; currency: string }) {
  const due = nextDue(item);
  const free = isFree(item);
  const end = item.endsOn;
  const left = end ? diffDays(end, today()) : null;
  const upcoming = due ? [0, 1, 2].map((k) => dateOf(item, due.index + k)).filter((d) => !end || d < end) : [];
  return (
    <>
      <div className="stats">
        {free ? (
          <>
            <div className="stat">
              <span>Time left</span>
              <b className="num">{left == null ? '—' : left < 0 ? 'Ended' : left === 0 ? 'Last day' : left === 1 ? '1 day' : `${left} days`}</b>
            </div>
            <div className="stat">
              <span>Ends on</span>
              <b>{end ? shortDate(end, true) : '—'}</b>
            </div>
          </>
        ) : (
          <>
            <div className="stat">
              <span>Next charge</span>
              <b>{due ? relative(due.date) : '—'}</b>
            </div>
            <div className="stat">
              <span>{end ? 'Ends on' : 'Per year'}</span>
              <b className="num">{end ? shortDate(end, true) : money(Math.round(item.amount * perMonth(item.cycle) * 12), currency)}</b>
            </div>
          </>
        )}
      </div>
      {(upcoming.length > 0 || (end && left! >= 0)) && (
        <div className="group timeline">
          {upcoming.map((d, i) => (
            <div className="tl-row" key={d}>
              <span className="tl-mark" style={i === 0 ? { background: 'rgba(255,255,255,.9)', boxShadow: 'none' } : undefined} />
              <span style={{ flex: 1 }}>{shortDate(d, true)}</span>
              <span className="muted num">{money(item.amount, currency)}</span>
            </div>
          ))}
          {end && left! >= 0 && (
            <div className="tl-row">
              <span className="tl-mark" style={{ background: 'var(--ember)', boxShadow: 'none' }} />
              <span style={{ flex: 1 }}>{shortDate(end, true)}</span>
              <span className="muted">Last day</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function LoanBody({ item, currency }: { item: Item; currency: string }) {
  const s = loanStats(item);
  const now = today();
  const start = Math.max(0, s.paid - 2);
  const rows = Array.from({ length: Math.min(5, s.tenure - start) }, (_, j) => start + j);
  const payments = new Map((item.payments ?? []).map((p) => [p.index, p]));
  return (
    <>
      <div className="stats">
        <div className="stat">
          <span>Paid</span>
          <b className="num">
            {s.paid}
            <span className="faint"> / {s.tenure}</span>
          </b>
        </div>
        <div className="stat">
          <span>{s.outstanding != null ? 'Principal owed' : 'Left to pay'}</span>
          <b className="num">{compact(s.outstanding != null ? s.outstanding : s.remainingAmount, currency)}</b>
        </div>
        <div className="stat">
          <span>Ends</span>
          <b>{monthYear(s.lastDate, true)}</b>
        </div>
        <div className="stat">
          <span>{item.noCost ? 'Interest' : s.totalInterest != null ? 'Total interest' : 'EMIs left'}</span>
          <b className="num">{item.noCost ? 'None' : s.totalInterest != null ? compact(Math.max(0, s.totalInterest), currency) : s.left}</b>
        </div>
      </div>
      <div className="meter" style={{ marginTop: 14, height: 8, ...tintStyle(item) }}>
        <motion.span
          style={{ background: 'linear-gradient(90deg, color-mix(in oklab, var(--tint) 60%, white), #fff)' }}
          initial={{ width: 0 }}
          animate={{ width: `${s.progress * 100}%` }}
          transition={{ type: 'spring', stiffness: 110, damping: 22 }}
        />
      </div>
      {rows.length > 0 && (
        <div className="group timeline">
          {rows.map((k) => {
            const d = dateOf(item, k);
            const paid = k < s.paid;
            const late = !paid && d < now;
            const p = payments.get(k);
            return (
              <div className="tl-row" key={k}>
                <span className={`tl-mark ${paid ? 'paid' : late ? 'late' : ''}`} />
                <span style={{ flex: 1 }}>
                  {shortDate(d, true)}
                  <span className="faint num" style={{ fontSize: 13 }}>
                    {' '}
                    · {k + 1}
                  </span>
                </span>
                <span className={`num ${paid ? 'mint' : late ? 'ember' : 'muted'}`} style={{ fontSize: 14 }}>
                  {paid ? (p?.source === 'shortcut' ? 'Paid · SMS' : 'Paid') : late ? 'Late' : money(item.amount, currency)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
