import { ArrowCounterClockwise, ArrowsDownUp, CalendarBlank, Plus, Sparkle } from '@phosphor-icons/react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Amount } from '../components/Amount';
import { DebtRow, debtTint } from '../components/DebtRow';
import type { AddKind } from '../components/KindSeg';
import { LoanCard, NextCard, SubRow, tintStyle } from '../components/Items';
import { Logo } from '../components/Logo';
import { LogoCluster } from '../components/LogoCluster';
import { Glass } from '../glass/Glass';
import { monthName, monthYear, relative, today } from '../lib/date';
import { debtStatus, isSettled, leftOf, paidOf, sortDebts, urgentDebts } from '../lib/debts';
import type { Debt, Item } from '../lib/model';
import { compact, money } from '../lib/money';
import { debtFreeDate, isActive, isClosed, isEmi, isEnded, loanStats, monthlyCost, monthSummary, nextDue, overdue, upcoming } from '../lib/schedule';
import { actions } from '../lib/store';

type Sort = 'due' | 'price' | 'name';
const SORT_LABEL: Record<Sort, string> = { due: 'Next due', price: 'Price', name: 'Name' };

type Seg = 'sub' | 'emi' | 'debt';
const SEG_LABEL: Record<Seg, string> = { sub: 'Subscriptions', emi: 'EMIs', debt: 'Debts' };

interface Props {
  items: Item[];
  debts: Debt[];
  currency: string;
  onOpen: (id: string) => void;
  onOpenDebt: (id: string) => void;
  onAdd: (kind?: AddKind) => void;
  onPay: (id: string) => void;
  onRestore: () => void;
}

export function Overview({ items, debts, currency, onOpen, onOpenDebt, onAdd, onPay, onRestore }: Props) {
  const [seg, setSeg] = useState<Seg>('sub');
  const [sort, setSort] = useState<Sort>('due');
  const now = today();

  const month = useMemo(() => monthSummary(items, now), [items, now]);
  const next = useMemo(() => upcoming(items, now, 10), [items, now]);
  const late = useMemo(() => overdue(items, now), [items, now]);
  const active = useMemo(() => items.filter(isActive), [items]);
  const weights = useMemo(() => active.map(monthlyCost), [active]);

  const subs = useMemo(() => {
    const xs = items.filter((i) => !isEmi(i));
    const key = (i: Item) => (isEnded(i) ? '9999' : nextDue(i)?.date ?? i.endsOn ?? '9998');
    xs.sort((a, b) => {
      const aOff = !!a.paused || isEnded(a);
      const bOff = !!b.paused || isEnded(b);
      if (aOff !== bOff) return aOff ? 1 : -1;
      if (sort === 'price') return monthlyCost(b) - monthlyCost(a) || b.amount - a.amount;
      if (sort === 'name') return a.name.localeCompare(b.name);
      return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
    });
    return xs;
  }, [items, sort]);

  const loans = useMemo(() => {
    const xs = items.filter(isEmi);
    return xs.sort((a, b) => Number(isClosed(a)) - Number(isClosed(b)) || (nextDue(a)?.date ?? '9') .localeCompare(nextDue(b)?.date ?? '9'));
  }, [items]);

  const debtList = useMemo(() => sortDebts(debts), [debts]);
  const openDebts = debtList.filter((d) => !isSettled(d));
  const dueDebts = useMemo(() => urgentDebts(debts), [debts]);

  if (!items.length && !debts.length) return <Empty onAdd={onAdd} onRestore={onRestore} />;

  // Subscriptions and EMIs are kept apart: one total would mix two kinds of money.
  const part = (emi: boolean) => {
    const ds = month.dues.filter((d) => isEmi(d.item) === emi);
    const total = ds.reduce((s, d) => s + d.amount, 0);
    const paid = ds.filter((d) => d.paid).reduce((s, d) => s + d.amount, 0);
    return { total, paid };
  };
  // Debts aren't monthly: this is everything still owed, and how much of it is paid back.
  const debtPart = {
    total: openDebts.reduce((s, d) => s + d.amount, 0),
    paid: openDebts.reduce((s, d) => s + paidOf(d), 0),
  };
  const parts = [
    { key: 'sub', label: 'Subscriptions', show: subs.length > 0, ...part(false) },
    { key: 'emi', label: 'EMIs', show: loans.length > 0, ...part(true) },
    { key: 'debt', label: 'Debts', show: openDebts.length > 0, ...debtPart },
  ].filter((p) => p.show);
  const freeOn = debtFreeDate(items);
  const loanLeft = loans.filter((l) => !isClosed(l)).reduce((s, l) => s + loanStats(l).remainingAmount, 0);

  return (
    <>
      <section className="hero">
        <div className="card hero-main">
          <div className="label">
            <CalendarBlank size={16} />
            {monthName(now)}
          </div>
          {parts.map((p, n) => (
            <div key={p.key} className="hero-part">
              <div className="hero-row">
                <span>{p.label}</span>
                <span className="muted num">{compact(p.total - p.paid, currency)} left</span>
              </div>
              <Amount value={p.total} currency={currency} max={parts.length > 1 ? 32 : 40} />
              <div className="meter" role="progressbar" aria-label={`${p.label} paid`} aria-valuenow={Math.round((p.total ? p.paid / p.total : 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
                <motion.span initial={{ width: 0 }} animate={{ width: `${(p.total ? p.paid / p.total : 0) * 100}%` }} transition={{ type: 'spring', stiffness: 90, damping: 20, delay: 0.15 + n * 0.08 }} />
              </div>
            </div>
          ))}
        </div>
        <div className="card cluster-card">
          <LogoCluster items={active} weights={weights} />
          <div className="cluster-count">
            <b className="num">{active.length}</b>
            <span className="muted">active</span>
          </div>
        </div>
      </section>

      <AnimatePresence>
        {late.map((d) => (
          <motion.div key={d.item.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <div className="alert" style={tintStyle(d.item)}>
              <Logo item={d.item} size={34} />
              <button className="alert-text" style={{ textAlign: 'left' }} onClick={() => onOpen(d.item.id)}>
                <b>{d.item.name}</b>
                <div className="ember" style={{ fontSize: 13 }}>
                  {relative(d.date)} · {money(d.amount, currency)}
                </div>
              </button>
              <motion.button className="pay-btn" whileTap={{ scale: 0.94 }} onClick={() => onPay(d.item.id)}>
                Mark paid
              </motion.button>
            </div>
          </motion.div>
        ))}
        {dueDebts.map((d) => (
          <motion.div key={d.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <div className="alert" style={debtTint(d)}>
              <Logo name={d.name} color={d.color} size={34} />
              <button className="alert-text" style={{ textAlign: 'left' }} onClick={() => onOpenDebt(d.id)}>
                <b>{d.name}</b>
                <div className="ember" style={{ fontSize: 13 }}>
                  {debtStatus(d).text} · {money(leftOf(d), currency)}
                </div>
              </button>
              <motion.button className="pay-btn" whileTap={{ scale: 0.94 }} onClick={() => onOpenDebt(d.id)}>
                Pay back
              </motion.button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {next.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="section-title">Up next</h2>
          </div>
          <div className="rail">
            {next.map((d) => (
              <NextCard key={d.item.id + (d.ends ? ':end' : '')} due={d} currency={currency} onOpen={() => onOpen(d.item.id)} />
            ))}
          </div>
        </>
      )}

      <div style={{ marginTop: 26 }}>
        <Glass radius="pill" className="seg" role="tablist">
          {(['sub', 'emi', 'debt'] as const).map((k) => (
            <button key={k} role="tab" aria-selected={seg === k} onClick={() => setSeg(k)}>
              {seg === k && <motion.span layoutId="seg-pill" className="seg-pill" transition={{ type: 'spring', stiffness: 460, damping: 34 }} />}
              <span style={{ position: 'relative' }}>{SEG_LABEL[k]}</span>
              <span className="seg-count num" style={{ position: 'relative' }}>
                {k === 'sub' ? subs.length : k === 'emi' ? loans.length : openDebts.length}
              </span>
            </button>
          ))}
        </Glass>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {seg === 'debt' ? (
          <motion.div key="debt" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 14 }} transition={{ duration: 0.22 }}>
            {debtList.length ? (
              <>
                <div className="section-head" style={{ marginTop: 18 }}>
                  <span className="muted num" style={{ fontSize: 14 }}>
                    {openDebts.length ? `${compact(openDebts.reduce((s, d) => s + leftOf(d), 0), currency)} to pay back` : 'All paid back'}
                  </span>
                  <button className="sort-btn" onClick={() => onAdd('debt')}>
                    Add
                    <Plus size={15} />
                  </button>
                </div>
                <div className="card list">
                  <AnimatePresence initial={false}>
                    {debtList.map((d) => (
                      <DebtRow key={d.id} debt={d} currency={currency} onOpen={() => onOpenDebt(d.id)} />
                    ))}
                  </AnimatePresence>
                </div>
              </>
            ) : (
              <div style={{ marginTop: 18 }}>
                <InlineEmpty label="No debts. Money you owe friends, rent, gym fees…" onAdd={() => onAdd('debt')} />
              </div>
            )}
          </motion.div>
        ) : seg === 'sub' ? (
          <motion.div key="sub" initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.22 }}>
            <div className="section-head" style={{ marginTop: 18 }}>
              <span className="muted num" style={{ fontSize: 14 }}>
                {compact(subs.reduce((s, i) => s + monthlyCost(i), 0), currency)} / month
              </span>
              <button className="sort-btn" onClick={() => setSort(sort === 'due' ? 'price' : sort === 'price' ? 'name' : 'due')}>
                {SORT_LABEL[sort]}
                <ArrowsDownUp size={15} />
              </button>
            </div>
            {subs.length ? (
              <div className="card list">
                <AnimatePresence initial={false}>
                  {subs.map((i) => (
                    <SubRow key={i.id} item={i} currency={currency} onOpen={() => onOpen(i.id)} />
                  ))}
                </AnimatePresence>
              </div>
            ) : (
              <InlineEmpty label="No subscriptions" onAdd={() => onAdd('sub')} />
            )}
          </motion.div>
        ) : (
          <motion.div key="emi" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 14 }} transition={{ duration: 0.22 }}>
            {loans.length ? (
              <>
                {freeOn && (
                  <div className="card debt-free" style={{ marginTop: 18 }}>
                    <div>
                      <div className="label">Debt-free</div>
                      <div style={{ fontSize: 22, letterSpacing: '-0.02em', marginTop: 2 }}>{monthYear(freeOn)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="label" style={{ justifyContent: 'flex-end' }}>
                        To go
                      </div>
                      <div className="num" style={{ fontSize: 22, letterSpacing: '-0.02em', marginTop: 2 }}>
                        {compact(loanLeft, currency)}
                      </div>
                    </div>
                  </div>
                )}
                <div style={{ marginTop: freeOn ? 0 : 18 }}>
                  <AnimatePresence initial={false}>
                    {loans.map((i) => (
                      <LoanCard key={i.id} item={i} currency={currency} onOpen={() => onOpen(i.id)} onPay={() => onPay(i.id)} />
                    ))}
                  </AnimatePresence>
                </div>
              </>
            ) : (
              <div style={{ marginTop: 18 }}>
                <InlineEmpty label="No EMIs" onAdd={() => onAdd('emi')} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function InlineEmpty({ label, onAdd }: { label: string; onAdd: () => void }) {
  return (
    <div className="card empty" style={{ padding: '26px 20px' }}>
      <p style={{ marginBottom: 14 }}>{label}</p>
      <button className="text-btn" onClick={onAdd}>
        <Plus size={16} />
        Add
      </button>
    </div>
  );
}

const DEMO = ['netflix', 'spotify', 'chatgpt', 'icloud', 'youtube', 'hdfc', 'figma', 'duolingo'];

function Empty({ onAdd, onRestore }: { onAdd: () => void; onRestore: () => void }) {
  return (
    <div className="card empty" style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 0 }}>
        {DEMO.map((k, i) => (
          <motion.span
            key={k}
            style={{ marginLeft: i ? -10 : 0, borderRadius: 14, boxShadow: '0 0 0 2px #0b0e14', display: 'inline-flex', zIndex: DEMO.length - i }}
            initial={{ opacity: 0, y: 12, rotate: -8 }}
            animate={{ opacity: 1, y: [0, -3, 0], rotate: (i - 3.5) * 3 }}
            transition={{ opacity: { delay: i * 0.05 }, rotate: { type: 'spring', delay: i * 0.05 }, y: { duration: 3 + i * 0.3, repeat: Infinity, ease: 'easeInOut' } }}
          >
            <Logo brandKey={k} size={40} />
          </motion.span>
        ))}
      </div>
      <h3>Nothing tracked yet</h3>
      <p>Subscriptions, EMIs and debts in one place.</p>
      <div className="empty-actions">
        <button className="text-btn primary" onClick={onAdd}>
          <Plus size={16} />
          Add first
        </button>
        <button className="text-btn" onClick={onRestore}>
          <ArrowCounterClockwise size={16} />
          Restore
        </button>
        <button className="text-btn" onClick={() => actions.sample()}>
          <Sparkle size={16} />
          Sample data
        </button>
      </div>
    </div>
  );
}
