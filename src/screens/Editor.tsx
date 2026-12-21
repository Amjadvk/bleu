import { CaretLeft, MagnifyingGlass, Plus, X } from '@phosphor-icons/react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KindSeg } from '../components/KindSeg';
import { Logo } from '../components/Logo';
import { Switch } from '../components/Switch';
import { enablePush, usePushStatus } from '../lib/push';
import { CATEGORIES, LOAN_TYPES, searchBrands, SWATCHES, type Brand, type Category, type Kind, type LoanType } from '../lib/catalog';
import { addMonths, indexOnOrAfter, parts, today, type Cycle } from '../lib/date';
import { asDomain, suggest, suggestionKey, titleCase, type Suggestion } from '../lib/logos';
import { CURRENCIES, type Item } from '../lib/model';
import { currencySymbol, money } from '../lib/money';
import { anchorFrom, backfillCount, dateOf, emiFor, paidCount } from '../lib/schedule';
import { actions, uid } from '../lib/store';
import { toast } from '../lib/toast';

const CYCLES: { label: string; c: Cycle }[] = [
  { label: 'Monthly', c: { every: 1, unit: 'month' } },
  { label: 'Yearly', c: { every: 1, unit: 'year' } },
  { label: 'Quarterly', c: { every: 3, unit: 'month' } },
  { label: 'Weekly', c: { every: 1, unit: 'week' } },
];
const sameCycle = (a: Cycle, b: Cycle) => a.every === b.every && a.unit === b.unit;

interface Props {
  editing?: Item;
  startKind?: Kind;
  currency: string;
  onDone: (id?: string) => void;
  /** Debt picked in the kind switch; debts have their own form */
  onDebt?: () => void;
}

interface Draft {
  kind: Kind;
  brand?: string;
  name: string;
  color: string;
  amount: string;
  free: boolean;
  cycle: Cycle;
  next: string;
  endsOn: string;
  domain: string;
  icon: string;
  category: Category;
  note: string;
  loanType: LoanType;
  tenure: string;
  paidBefore: string;
  principal: string;
  rate: string;
  noCost: boolean;
}

function draftFrom(i: Item): Draft {
  // Works for paused and closed items too, so saving without changes never shifts the schedule.
  const nd =
    i.kind === 'emi'
      ? dateOf(i, paidCount(i))
      : dateOf(i, Math.max(0, indexOnOrAfter(i.anchor, i.cycle, today(), i.day)));
  return {
    kind: i.kind,
    brand: i.brand,
    name: i.name,
    color: i.color,
    amount: i.kind === 'sub' && i.amount === 0 ? '' : String(i.amount),
    free: i.kind === 'sub' && i.amount === 0,
    cycle: i.cycle,
    next: nd,
    endsOn: i.endsOn ?? '',
    domain: i.domain ?? '',
    icon: i.icon ?? '',
    category: i.category ?? 'Other',
    note: i.note ?? '',
    loanType: i.loanType ?? 'Personal',
    tenure: i.tenure ? String(i.tenure) : '',
    paidBefore: String(i.paidBefore ?? 0),
    principal: i.principal ? String(i.principal) : '',
    rate: i.rate != null ? String(i.rate) : '',
    noCost: !!i.noCost,
  };
}

function blank(kind: Kind, brand?: Brand, name = '', domain = '', icon = ''): Draft {
  const t = today();
  return {
    kind,
    brand: brand?.key,
    name: brand?.name ?? name,
    color: brand?.hex ?? SWATCHES[5],
    amount: '',
    free: false,
    cycle: { every: 1, unit: 'month' },
    next: kind === 'emi' ? addMonths(t, 1, 5) : t,
    endsOn: '',
    domain,
    icon,
    category: brand?.category ?? 'Other',
    note: '',
    loanType: brand?.key === 'applefin' ? 'Gadget' : 'Personal',
    tenure: '',
    paidBefore: '0',
    principal: '',
    rate: '',
    noCost: false,
  };
}

export function Editor({ editing, startKind = 'sub', currency, onDone, onDebt }: Props) {
  const [kind, setKind] = useState<Kind>(editing?.kind ?? startKind);
  const [step, setStep] = useState<'pick' | 'form'>(editing ? 'form' : 'pick');
  const [q, setQ] = useState('');
  const push = usePushStatus();
  const [d, setD] = useState<Draft>(() => (editing ? draftFrom(editing) : blank(startKind)));
  const set = (patch: Partial<Draft>) =>
    setD((x) => {
      const n = { ...x, ...patch };
      // A no-cost EMI is the price split evenly, so fill the amount in as price or tenure change.
      if (n.kind === 'emi' && n.noCost && ('principal' in patch || 'tenure' in patch || 'noCost' in patch)) {
        const p = Number(n.principal);
        const t = Math.round(Number(n.tenure));
        if (p > 0 && t > 0) n.amount = String(Math.round((p / t) * 100) / 100);
      }
      return n;
    });
  const country = (CURRENCIES.find((c) => c.code === currency)?.locale.split('-')[1] ?? 'IN').toLowerCase();

  const results = useMemo(() => searchBrands(q, kind), [q, kind]);

  // Logos for names that are not in the catalog, looked up as the user types.
  // Tagged with the query they belong to, so a previous search's results never show for a new one.
  const [sugs, setSugs] = useState<{ q: string; list: Suggestion[] }>({ q: '', list: [] });
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      suggest(q, ctl.signal, country).then((xs) => {
        if (ctl.signal.aborted) return;
        const taken = new Set(results.flatMap((b) => [b.domain, b.name.toLowerCase()]));
        setSugs({ q, list: xs.filter((x) => !(x.domain && taken.has(x.domain)) && !taken.has(x.name.toLowerCase())) });
      });
    }, 320);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, results, country]);
  const shownSugs = q.trim().length >= 2 && sugs.q === q ? sugs.list : [];

  const choose = (b?: Brand, s?: Suggestion) => {
    const typed = titleCase(q);
    // App names can differ from what was typed ("Bajaj Finance" for "bajaj finserv"); keep the typed name then.
    const name = s && (typed.length < 3 || s.name.toLowerCase().includes(typed.toLowerCase())) ? s.name : typed;
    setD(blank(kind, b, b ? '' : name, s?.domain ?? '', s?.icon ?? ''));
    setStep('form');
  };

  const amount = Number(d.amount);
  const tenure = Math.round(Number(d.tenure));
  const paidBefore = Math.max(0, Math.round(Number(d.paidBefore) || 0));
  const free = d.kind === 'sub' && d.free;
  const emi = d.kind === 'emi';
  // What still stops Save, and the field to take the user to.
  const missing: [string, string] | null = !d.name.trim()
    ? ['Add a name', 'f-name']
    : emi && d.noCost && !(Number(d.principal) > 0) && !(amount > 0)
      ? ['Add the price', 'f-prin']
      : !free && !(amount > 0)
        ? [emi ? 'Add the EMI amount' : 'Add the amount', 'f-amount']
        : !d.next
          ? [emi ? 'Pick the next due date' : 'Pick the next billing date', 'f-next']
          : emi && !(tenure > 0)
            ? ['Add the tenure', 'f-ten']
            : emi && paidBefore > tenure
              ? ['Already paid is more than the tenure', 'f-paid']
              : null;
  const valid = !missing;

  const save = () => {
    if (missing) {
      toast({ text: missing[0], tone: 'warn' });
      const el = document.getElementById(missing[1]);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const day = parts(d.next)[2];
    const base = {
      kind: d.kind,
      brand: d.brand,
      name: d.name.trim(),
      color: d.color,
      amount: free ? 0 : amount,
      note: d.note.trim() || undefined,
      domain: d.brand ? undefined : asDomain(d.domain) ?? undefined,
      icon: d.brand ? undefined : d.icon || undefined,
      day,
    };
    let item: Item;
    if (d.kind === 'emi') {
      const done = paidBefore + (editing?.payments?.length ?? 0);
      item = {
        ...(editing ?? { id: uid(), createdAt: Date.now(), payments: [] }),
        ...base,
        cycle: { every: 1, unit: 'month' },
        anchor: anchorFrom(d.next, { every: 1, unit: 'month' }, done, day),
        loanType: d.loanType,
        tenure,
        paidBefore,
        principal: Number(d.principal) || undefined,
        rate: d.noCost ? 0 : d.rate === '' ? undefined : Number(d.rate),
        noCost: d.noCost || undefined,
      } as Item;
    } else {
      item = {
        ...(editing ?? { id: uid(), createdAt: Date.now() }),
        ...base,
        cycle: d.cycle,
        anchor: anchorFrom(d.next, d.cycle, backfillCount(d.cycle), day),
        category: d.category,
        endsOn: d.endsOn || undefined,
      } as Item;
    }
    if (editing) actions.update(editing.id, item);
    else actions.add(item);
    toast({ text: editing ? 'Saved' : `${item.name} added` });
    onDone(item.id);
  };

  const sym = currencySymbol(currency);
  const calcEmi = !d.noCost && Number(d.principal) > 0 && tenure > 0 && d.rate !== '' ? emiFor(Number(d.principal), Number(d.rate), tenure) : 0;

  return (
    <>
      <div className="sheet-head" style={{ padding: '0 0 8px', margin: '-4px -6px 0' }}>
        <div style={{ width: 88 }}>
          {step === 'form' && !editing ? (
            <button className="round-btn" aria-label="Back" onClick={() => setStep('pick')}>
              <CaretLeft size={18} />
            </button>
          ) : (
            <button className="round-btn" aria-label="Close" onClick={() => onDone()}>
              <X size={18} />
            </button>
          )}
        </div>
        <div className="sheet-title">{editing ? 'Edit' : step === 'pick' ? 'Add' : d.kind === 'emi' ? 'New EMI' : 'New subscription'}</div>
        <div style={{ width: 88, display: 'flex', justifyContent: 'flex-end' }}>
          {step === 'form' && (
            <button className="text-btn primary" aria-disabled={!valid} onClick={save}>
              Save
            </button>
          )}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {step === 'pick' ? (
          <motion.div key="pick" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
            <KindSeg value={kind} onChange={(k) => (k === 'debt' ? onDebt?.() : setKind(k))} />
            <label className="search">
              <MagnifyingGlass size={18} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={kind === 'sub' ? 'Netflix, Spotify, iCloud…' : 'Lender'}
                onKeyDown={(e) => e.key === 'Enter' && (results[0] ? choose(results[0]) : choose())}
                aria-label="Search"
              />
            </label>
            <div className="brand-grid">
              <motion.button className="brand-cell" whileTap={{ scale: 0.92 }} onClick={() => choose()}>
                <span className="logo" style={{ width: 52, height: 52, borderRadius: 16, background: 'rgba(255,255,255,.08)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.1)' }}>
                  <Plus size={22} />
                </span>
                <span>{q.trim() ? q.trim() : 'Custom'}</span>
              </motion.button>
              {results.map((b, i) => (
                <motion.button
                  key={b.key}
                  className="brand-cell"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => choose(b)}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(i, 16) * 0.012, type: 'spring', stiffness: 500, damping: 30 }}
                >
                  <Logo brandKey={b.key} size={52} />
                  <span>{b.name}</span>
                </motion.button>
              ))}
              {shownSugs.map((s) => (
                <motion.button
                  key={suggestionKey(s)}
                  className="brand-cell"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => choose(undefined, s)}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                >
                  <Logo domain={s.domain} icon={s.icon} name={s.name} size={52} />
                  <span>{s.name}</span>
                  {s.domain && <span className="brand-domain">{s.domain}</span>}
                </motion.button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.2 }}>
            <div className="form-hero">
              <motion.div key={d.color} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 20 }}>
                <Logo
                  brandKey={d.brand}
                  name={d.name || '?'}
                  color={d.color}
                  domain={d.brand ? undefined : asDomain(d.domain) ?? undefined}
                  icon={d.brand ? undefined : d.icon || undefined}
                  size={64}
                />
              </motion.div>
              <input id="f-name" className="name-input" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Name" aria-label="Name" />
              {free ? (
                <motion.div className="amount-free" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  Free
                </motion.div>
              ) : (
                <AmountInput value={d.amount} onChange={(v) => set({ amount: v })} sym={sym} autoFocus={!editing} />
              )}
              {d.kind === 'sub' && !free && (
                <div className="chips" role="group" aria-label="Billing cycle" style={{ justifyContent: 'center' }}>
                  {CYCLES.map((c) => (
                    <button key={c.label} className="chip" aria-pressed={sameCycle(d.cycle, c.c)} onClick={() => set({ cycle: c.c })}>
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {d.kind === 'sub' ? (
              <>
                <div className="group">
                  <div className="field">
                    <label htmlFor="f-free">Free plan</label>
                    <Switch
                      id="f-free"
                      on={d.free}
                      onChange={(on) => set({ free: on, endsOn: on && !d.endsOn ? addMonths(today(), 1) : d.endsOn })}
                    />
                  </div>
                  {!free && (
                    <div className="field">
                      <label htmlFor="f-next">Next billing</label>
                      <input id="f-next" type="date" value={d.next} onChange={(e) => set({ next: e.target.value })} />
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="f-end">Ends on</label>
                    {d.endsOn ? (
                      <>
                        <input id="f-end" type="date" value={d.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
                        <button className="field-clear" aria-label="Remove end date" onClick={() => set({ endsOn: '' })}>
                          <X size={13} weight="bold" />
                        </button>
                      </>
                    ) : (
                      <button id="f-end" className="field-add" onClick={() => set({ endsOn: !free && d.next > today() ? d.next : addMonths(today(), 1) })}>
                        Add
                      </button>
                    )}
                  </div>
                  {d.endsOn && (push === 'off' || push === 'busy') && (
                    <div className="field">
                      <label htmlFor="f-remind">Remind me</label>
                      <Switch
                        id="f-remind"
                        on={false}
                        disabled={push === 'busy'}
                        onChange={() => enablePush().then((r) => toast({ text: r.text, tone: r.ok ? undefined : 'warn' }))}
                      />
                    </div>
                  )}
                </div>
                {d.endsOn && push === 'install' && <p className="hint">Add Bleu to your Home Screen to get a reminder before it ends.</p>}
                <div className="group">
                  <div className="field">
                    <label htmlFor="f-cat">Category</label>
                    <select id="f-cat" value={d.category} onChange={(e) => set({ category: e.target.value as Category })}>
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="f-note">Note</label>
                    <input id="f-note" value={d.note} onChange={(e) => set({ note: e.target.value })} placeholder="Family plan, card…" />
                  </div>
                  {!d.brand && (
                    <div className="field">
                      <label htmlFor="f-site">Website</label>
                      <input
                        id="f-site"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={d.domain}
                        onChange={(e) => set({ domain: e.target.value.trim(), icon: '' })}
                        placeholder="For the logo"
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="group">
                  <div className="field">
                    <label htmlFor="f-next">Next due</label>
                    <input id="f-next" type="date" value={d.next} onChange={(e) => set({ next: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="f-ten">Tenure</label>
                    <input id="f-ten" inputMode="numeric" value={d.tenure} onChange={(e) => set({ tenure: e.target.value.replace(/\D/g, '') })} placeholder="Required" />
                    {d.tenure && <span className="suffix">months</span>}
                  </div>
                  <div className="field">
                    <label htmlFor="f-paid">Already paid</label>
                    <input id="f-paid" inputMode="numeric" value={d.paidBefore} onChange={(e) => set({ paidBefore: e.target.value.replace(/\D/g, '') })} placeholder="0" />
                    <span className="suffix">EMIs</span>
                  </div>
                  <div className="field">
                    <label htmlFor="f-nocost">No-cost EMI</label>
                    <Switch id="f-nocost" on={d.noCost} onChange={(on) => set({ noCost: on })} />
                  </div>
                  {d.noCost && (
                    <div className="field">
                      <label htmlFor="f-prin">Price</label>
                      <input id="f-prin" inputMode="decimal" value={d.principal} onChange={(e) => set({ principal: e.target.value.replace(/[^\d.]/g, '') })} placeholder={`${sym}0`} />
                    </div>
                  )}
                </div>

                <div className="form-label">Loan type</div>
                <div className="chips">
                  {LOAN_TYPES.map((t) => (
                    <button key={t} className="chip" aria-pressed={d.loanType === t} onClick={() => set({ loanType: t })}>
                      {t}
                    </button>
                  ))}
                </div>

                {!d.noCost && (
                  <>
                    <div className="form-label">Optional</div>
                    <div className="group">
                      <div className="field">
                        <label htmlFor="f-prin">Loan amount</label>
                        <input id="f-prin" inputMode="decimal" value={d.principal} onChange={(e) => set({ principal: e.target.value.replace(/[^\d.]/g, '') })} placeholder={`${sym}0`} />
                      </div>
                      <div className="field">
                        <label htmlFor="f-rate">Interest</label>
                        <input id="f-rate" inputMode="decimal" value={d.rate} onChange={(e) => set({ rate: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
                        <span className="suffix">% p.a.</span>
                      </div>
                    </div>
                  </>
                )}
                {calcEmi > 0 && Math.abs(calcEmi - amount) > 1 && (
                  <button className="calc-btn" style={{ margin: '10px 4px 0' }} onClick={() => set({ amount: String(Math.round(calcEmi)) })}>
                    Use calculated EMI {money(Math.round(calcEmi), currency)}
                  </button>
                )}
                {!d.noCost && Number(d.principal) > 0 && amount > 0 && tenure > 0 && amount * tenure > Number(d.principal) && (
                  <p className="hint num">Interest over the loan {money(Math.round(amount * tenure - Number(d.principal)), currency)}</p>
                )}
              </>
            )}

            {!d.brand && (
              <>
                <div className="form-label">Colour</div>
                <div className="swatches">
                  {SWATCHES.map((c) => (
                    <button key={c} className="swatch" style={{ background: c }} aria-label={c} aria-pressed={d.color === c} onClick={() => set({ color: c })} />
                  ))}
                </div>
              </>
            )}
            {editing && d.kind === 'emi' && (editing.payments?.length ?? 0) > 0 && (
              <p className="hint">{editing.payments!.length} paid in Bleu · {paidCount(editing)} in total</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function AmountInput({ value, onChange, sym, autoFocus }: { value: string; onChange: (v: string) => void; sym: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) setTimeout(() => ref.current?.focus({ preventScroll: true }), 350);
  }, [autoFocus]);
  const shown = value || '0';
  // Steps down so long amounts still fit on a phone.
  const size = shown.length > 10 ? 30 : shown.length > 8 ? 36 : shown.length > 6 ? 42 : 48;
  return (
    <label className="amount-input num" style={{ fontSize: size }}>
      <span className="sym">{sym}</span>
      <span className="amount-box">
        <span className="amount-mirror" aria-hidden>
          {shown}
        </span>
        <input
          ref={ref}
          id="f-amount"
          // size=1 stops the input asking for its default ~20 characters; the mirror sets the width.
          size={1}
          inputMode="decimal"
          value={value}
          placeholder="0"
          aria-label="Amount"
          onChange={(e) => {
            let v = e.target.value.replace(/[^\d.]/g, '');
            const [a, ...b] = v.split('.');
            v = b.length ? `${a}.${b.join('').slice(0, 2)}` : a;
            onChange(v.slice(0, 12));
          }}
        />
      </span>
    </label>
  );
}
