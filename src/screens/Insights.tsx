import { motion } from 'motion/react';
import { useMemo } from 'react';
import { Amount } from '../components/Amount';
import { tintFor } from '../components/Items';
import { Logo } from '../components/Logo';
import { addMonths, monthEnd, monthStart, monthYear, parts, today } from '../lib/date';
import type { Item } from '../lib/model';
import { compact, money } from '../lib/money';
import { debtFreeDate, dueBetween, isActive, isClosed, isEmi, loanStats, monthlyCost } from '../lib/schedule';

const MON = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export function Insights({ items, currency, onOpen }: { items: Item[]; currency: string; onOpen: (id: string) => void }) {
  const now = today();
  const active = items.filter(isActive);
  const subs = active.filter((i) => !isEmi(i));
  const loans = items.filter((i) => isEmi(i) && !isClosed(i));
  const subMonthly = subs.reduce((s, i) => s + monthlyCost(i), 0);
  const emiMonthly = loans.filter((i) => !i.paused).reduce((s, i) => s + i.amount, 0);

  const months = useMemo(() => {
    const start = monthStart(now);
    return Array.from({ length: 12 }, (_, k) => {
      const m = addMonths(start, k);
      const total = dueBetween(items, m, monthEnd(m), now).reduce((s, d) => s + d.amount, 0);
      return { m, total };
    });
  }, [items, now]);
  const peak = Math.max(...months.map((x) => x.total), 1);

  const cats = useMemo(() => {
    const map = new Map<string, { total: number; color: string }>();
    for (const i of subs) {
      const k = i.category ?? 'Other';
      const cur = map.get(k) ?? { total: 0, color: tintFor(i) };
      cur.total += monthlyCost(i);
      map.set(k, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [subs]);
  const catMax = Math.max(...cats.map((c) => c[1].total), 1);

  const top = subs.filter((i) => monthlyCost(i) > 0).sort((a, b) => monthlyCost(b) - monthlyCost(a)).slice(0, 3);
  const freeOn = debtFreeDate(items);
  const loanLeft = loans.reduce((s, l) => s + loanStats(l).remainingAmount, 0);

  if (!items.length) {
    return (
      <div className="card empty">
        <p style={{ margin: 0 }}>Add a subscription or EMI to see where the money goes.</p>
      </div>
    );
  }

  return (
    <>
      <div className="card" style={{ padding: 18 }}>
        <div className="label">Every month, on average</div>
        <Amount value={Math.round(subMonthly + emiMonthly)} currency={currency} />
        <div className="stats" style={{ marginTop: 16 }}>
          <div className="stat">
            <span>Subscriptions</span>
            <b className="num">{money(Math.round(subMonthly), currency)}</b>
          </div>
          <div className="stat">
            <span>EMIs</span>
            <b className="num">{money(emiMonthly, currency)}</b>
          </div>
        </div>
        <div className="hero-row num" style={{ marginTop: 14 }}>
          <span className="muted">Subscriptions per year</span>
          <span>{money(Math.round(subMonthly * 12), currency)}</span>
        </div>
      </div>

      <div className="section-head">
        <h2 className="section-title">Next 12 months</h2>
      </div>
      <div className="card">
        <div className="month-bars">
          {months.map((x, i) => (
            <motion.div
              key={x.m}
              className={`month-bar ${i === 0 ? 'now' : ''}`}
              title={`${monthYear(x.m)}: ${money(x.total, currency)}`}
              initial={{ height: 0 }}
              animate={{ height: `${(x.total / peak) * 100}%` }}
              transition={{ type: 'spring', stiffness: 140, damping: 20, delay: i * 0.03 }}
            />
          ))}
        </div>
        <div className="month-labels">
          {months.map((x) => (
            <span key={x.m}>{MON[parts(x.m)[1] - 1]}</span>
          ))}
        </div>
        <div className="hero-row num" style={{ padding: '0 16px 16px' }}>
          <span className="muted">Total</span>
          <span>{money(months.reduce((s, x) => s + x.total, 0), currency)}</span>
        </div>
      </div>

      {cats.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="section-title">By category</h2>
            <span className="muted" style={{ fontSize: 13 }}>per month</span>
          </div>
          <div className="card bars">
            {cats.map(([name, c], i) => (
              <div className="bar-row" key={name}>
                <span>{name}</span>
                <span className="num muted">{money(Math.round(c.total), currency)}</span>
                <div className="meter">
                  <motion.span
                    style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${c.color} 70%, black), ${c.color})`, boxShadow: `0 0 12px ${c.color}55` }}
                    initial={{ width: 0 }}
                    animate={{ width: `${(c.total / catMax) * 100}%` }}
                    transition={{ type: 'spring', stiffness: 120, damping: 22, delay: i * 0.04 }}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {top.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="section-title">Costs the most</h2>
          </div>
          <div className="card list">
            {top.map((i) => (
              <button key={i.id} className="row" style={{ ['--tint' as string]: tintFor(i) }} onClick={() => onOpen(i.id)}>
                <Logo item={i} size={40} />
                <span className="row-main">
                  <span className="row-name" style={{ display: 'block' }}>{i.name}</span>
                  <span className="row-sub" style={{ display: 'block' }}>{compact(monthlyCost(i) * 12, currency)} a year</span>
                </span>
                <span className="row-amount num">{money(Math.round(monthlyCost(i)), currency)}<span className="faint" style={{ fontSize: 12 }}> /mo</span></span>
              </button>
            ))}
          </div>
        </>
      )}

      {freeOn && (
        <>
          <div className="section-head">
            <h2 className="section-title">Loans</h2>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <div className="stats">
              <div className="stat">
                <span>Debt-free</span>
                <b>{monthYear(freeOn, true)}</b>
              </div>
              <div className="stat">
                <span>Still to pay</span>
                <b className="num">{compact(loanLeft, currency)}</b>
              </div>
            </div>
            <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
              {loans.map((l) => {
                const s = loanStats(l);
                return (
                  <button key={l.id} onClick={() => onOpen(l.id)} style={{ display: 'grid', gap: 6, textAlign: 'left', ['--tint' as string]: tintFor(l) }} className="loan-line">
                    <div className="hero-row">
                      <span>{l.name}</span>
                      <span className="muted num">{Math.round(s.progress * 100)}%</span>
                    </div>
                    <div className="meter">
                      <motion.span
                        style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${tintFor(l)} 60%, black), ${tintFor(l)})` }}
                        initial={{ width: 0 }}
                        animate={{ width: `${s.progress * 100}%` }}
                        transition={{ type: 'spring', stiffness: 110, damping: 22 }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </>
  );
}
