import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { tintStyle } from '../components/Items';
import { Logo } from '../components/Logo';
import { Glass } from '../glass/Glass';
import { addMonths, daysInMonth, make, monthYear, parts, shortDate, today, weekday, weekdayIndex } from '../lib/date';
import type { Item } from '../lib/model';
import { compact, money } from '../lib/money';
import { endsBetween, monthSummary, type Due } from '../lib/schedule';
import { monthEnd } from '../lib/date';

export function Calendar({ items, currency, onOpen }: { items: Item[]; currency: string; onOpen: (id: string) => void }) {
  const now = today();
  const [cursor, setCursor] = useState(make(parts(now)[0], parts(now)[1], 1));
  const [dir, setDir] = useState(0);
  const [picked, setPicked] = useState<string | null>(now);

  const { dues, total, paid } = useMemo(() => monthSummary(items, cursor, now), [items, cursor, now]);
  // End dates sit on the calendar too, without touching the totals.
  const events = useMemo(() => [...dues, ...endsBetween(items, cursor, monthEnd(cursor), now)], [dues, items, cursor, now]);
  const byDay = useMemo(() => {
    const m = new Map<string, Due[]>();
    for (const d of events) m.set(d.date, [...(m.get(d.date) ?? []), d]);
    return m;
  }, [events]);

  const [y, mo] = parts(cursor);
  const lead = weekdayIndex(cursor);
  const count = daysInMonth(y, mo);
  const cells = Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => {
    const d = i - lead + 1;
    return d >= 1 && d <= count ? make(y, mo, d) : null;
  });

  const go = (n: number) => {
    setDir(n);
    const next = addMonths(cursor, n);
    setCursor(next);
    const [ny, nm] = parts(next);
    const [ty, tm] = parts(now);
    setPicked(ny === ty && nm === tm ? now : null);
  };

  const list = picked ? byDay.get(picked) ?? [] : [...events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  return (
    <>
      <div className="cal-head">
        <div>
          <div style={{ fontSize: 20, fontWeight: 500, letterSpacing: '-0.015em' }}>{monthYear(cursor)}</div>
        </div>
        <div className="cal-nav">
          <Glass as="button" radius="pill" tone="clear" press className="icon-btn" aria-label="Previous month" onClick={() => go(-1)}>
            <CaretLeft size={18} />
          </Glass>
          <Glass as="button" radius="pill" tone="clear" press className="icon-btn" aria-label="Next month" onClick={() => go(1)}>
            <CaretRight size={18} />
          </Glass>
        </div>
      </div>

      <motion.div
        className="card cal"
        onPanEnd={(_, info) => {
          if (Math.abs(info.offset.x) > 60 && Math.abs(info.offset.x) > Math.abs(info.offset.y)) go(info.offset.x < 0 ? 1 : -1);
        }}
        style={{ touchAction: 'pan-y' }}
      >
        <div className="cal-week">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={cursor}
            className="cal-grid"
            custom={dir}
            initial={{ opacity: 0, x: dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -40 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
          >
            {cells.map((d, i) => {
              if (!d) return <span key={i} className="cal-day out" />;
              const ds = byDay.get(d) ?? [];
              const late = ds.some((x) => x.overdue);
              return (
                <button
                  key={i}
                  className={`cal-day ${d === now ? 'today' : ''} ${d < now ? 'past' : ''}`}
                  aria-pressed={picked === d}
                  aria-label={`${shortDate(d)}, ${ds.length} due`}
                  onClick={() => setPicked(picked === d ? null : d)}
                >
                  <span className="cal-n">{parts(d)[2]}</span>
                  {ds.length > 0 && (
                    <span className="cal-logos" style={{ opacity: d < now && !late ? 0.55 : 1 }}>
                      {ds.slice(0, 2).map((x) => (
                        <Logo key={x.item.id} item={x.item} size={17} />
                      ))}
                      {ds.length > 2 && <span style={{ fontSize: 10, marginLeft: 2, color: 'var(--ink-2)' }}>+{ds.length - 2}</span>}
                    </span>
                  )}
                  {late && <span className="dot ember" style={{ position: 'absolute', top: 6, right: 7 }} />}
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <div className="card cal-total">
        <div>
          <div className="label">Month total</div>
          <div className="num" style={{ fontSize: 24, letterSpacing: '-0.02em', marginTop: 2 }}>
            {money(total, currency)}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="label" style={{ justifyContent: 'flex-end' }}>
            Paid
          </div>
          <div className="num muted" style={{ fontSize: 24, letterSpacing: '-0.02em', marginTop: 2 }}>
            {compact(paid, currency)}
          </div>
        </div>
      </div>

      <div className="section-head">
        <h2 className="section-title">
          {picked ? `${weekday(picked)}, ${shortDate(picked)}` : 'This month'}
          <small className="num">{list.length || ''}</small>
        </h2>
      </div>
      {list.length ? (
        <div className="card list">
          {list.map((d) => (
            <button key={d.item.id + d.date + (d.ends ? ':end' : '')} className="row" style={tintStyle(d.item)} onClick={() => onOpen(d.item.id)}>
              <Logo item={d.item} size={40} />
              <span className="row-main">
                <span className="row-name" style={{ display: 'block' }}>
                  {d.item.name}
                </span>
                <span className={`row-sub ${d.overdue ? 'ember' : ''}`} style={{ display: 'block' }}>
                  {picked ? (d.item.kind === 'emi' ? `EMI ${d.index + 1} of ${d.item.tenure}` : d.item.category ?? 'Subscription') : shortDate(d.date)}
                </span>
              </span>
              <span className="row-end">
                <span className="row-amount num" style={{ display: 'block' }}>
                  {d.ends ? (d.item.amount ? money(d.item.amount, currency) : 'Free') : money(d.amount, currency)}
                </span>
                <span className={`row-cycle ${d.ends ? (d.paid ? '' : 'ember') : d.paid ? 'mint' : d.overdue ? 'ember' : ''}`} style={{ display: 'block' }}>
                  {d.ends ? (d.paid ? 'Ended' : 'Ends') : d.paid ? 'Paid' : d.overdue ? 'Late' : 'Due'}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="card empty" style={{ padding: '22px' }}>
          <p style={{ margin: 0 }}>Nothing due</p>
        </div>
      )}
    </>
  );
}
