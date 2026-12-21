import { useSyncExternalStore } from 'react';
import { addDays, addMonths, today } from './date';
import type { Debt, Item, Payment, Repayment, Settings, State } from './model';
import { paidCount } from './schedule';

const KEY = 'bleu:v1';

const DEFAULT: State = {
  version: 1,
  items: [],
  debts: [],
  settings: { currency: 'INR', remindDays: 3 },
};

/** Fills in anything an older save doesn't have (data saved before debts existed has no `debts`). */
function normalize(s: Partial<State>): State {
  return {
    ...DEFAULT,
    ...s,
    items: Array.isArray(s.items) ? s.items : [],
    debts: Array.isArray(s.debts) ? s.debts.map((d) => ({ ...d, repayments: Array.isArray(d.repayments) ? d.repayments : [] })) : [],
    settings: { ...DEFAULT.settings, ...s.settings },
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    return normalize(JSON.parse(raw) as Partial<State>);
  } catch {
    return DEFAULT;
  }
}

let state: State = load();
const listeners = new Set<() => void>();

function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

// Another tab changed the data
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      state = load();
      listeners.forEach((l) => l());
    }
  });
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state), () => select(state));
}

export const getState = () => state;

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const setItems = (fn: (items: Item[]) => Item[]) => commit({ ...state, items: fn(state.items) });
const setDebts = (fn: (debts: Debt[]) => Debt[]) => commit({ ...state, debts: fn(state.debts) });

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export const actions = {
  add(item: Item) {
    setItems((xs) => [...xs, item]);
  },
  update(id: string, patch: Partial<Item>) {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  },
  remove(id: string): Item | undefined {
    const gone = state.items.find((x) => x.id === id);
    setItems((xs) => xs.filter((x) => x.id !== id));
    return gone;
  },
  restore(item: Item) {
    setItems((xs) => (xs.some((x) => x.id === item.id) ? xs : [...xs, item]));
  },
  togglePause(id: string) {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, paused: !x.paused } : x)));
  },
  /** Marks the next unpaid installment of an EMI as paid. Returns the payment. */
  markPaid(id: string, source: Payment['source'] = 'manual', amount?: number): Payment | null {
    const it = state.items.find((x) => x.id === id);
    if (!it || it.kind !== 'emi') return null;
    const k = paidCount(it);
    if (k >= (it.tenure ?? 0)) return null;
    const p: Payment = { index: k, paidOn: today(), amount: amount ?? it.amount, source };
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, payments: [...(x.payments ?? []), p] } : x)));
    return p;
  },
  undoPayment(id: string) {
    setItems((xs) =>
      xs.map((x) => (x.id === id && x.payments?.length ? { ...x, payments: x.payments.slice(0, -1) } : x)),
    );
  },
  settings(patch: Partial<Settings>) {
    commit({ ...state, settings: { ...state.settings, ...patch } });
  },
  replace(next: State) {
    commit(normalize(next));
  },
  clear() {
    commit({ ...state, items: [], debts: [] });
  },
  sample() {
    commit({ ...state, items: [...state.items, ...sampleItems()], debts: [...state.debts, ...sampleDebts()] });
  },

  // ---- debts
  addDebt(d: Debt) {
    setDebts((xs) => [...xs, d]);
  },
  updateDebt(id: string, patch: Partial<Debt>) {
    setDebts((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  },
  removeDebt(id: string): Debt | undefined {
    const gone = state.debts.find((x) => x.id === id);
    setDebts((xs) => xs.filter((x) => x.id !== id));
    return gone;
  },
  restoreDebt(d: Debt) {
    setDebts((xs) => (xs.some((x) => x.id === d.id) ? xs : [...xs, d]));
  },
  /** Records money paid back. Returns the repayment. */
  repay(id: string, amount: number): Repayment | null {
    if (!(amount > 0) || !state.debts.some((x) => x.id === id)) return null;
    const r: Repayment = { id: uid(), on: today(), amount: roundMoney(amount) };
    setDebts((xs) => xs.map((x) => (x.id === id ? { ...x, repayments: [...x.repayments, r] } : x)));
    return r;
  },
  removeRepayment(id: string, repaymentId: string) {
    setDebts((xs) => xs.map((x) => (x.id === id ? { ...x, repayments: x.repayments.filter((r) => r.id !== repaymentId) } : x)));
  },
};

export function exportJSON(): string {
  return JSON.stringify(state, null, 2);
}

export function importJSON(text: string): number {
  const parsed = JSON.parse(text) as State;
  if (!parsed || !Array.isArray(parsed.items)) throw new Error('Not a Bleu backup');
  for (const i of parsed.items) {
    if (typeof i.id !== 'string' || typeof i.name !== 'string' || typeof i.amount !== 'number' || !i.anchor || !i.cycle)
      throw new Error('Not a Bleu backup');
  }
  // Backups made before debts existed have none, which is fine.
  if (parsed.debts !== undefined) {
    if (!Array.isArray(parsed.debts)) throw new Error('Not a Bleu backup');
    for (const d of parsed.debts) {
      if (typeof d.id !== 'string' || typeof d.name !== 'string' || typeof d.amount !== 'number') throw new Error('Not a Bleu backup');
    }
  }
  actions.replace(parsed);
  return parsed.items.length + (parsed.debts?.length ?? 0);
}

function sampleDebts(): Debt[] {
  const t = today();
  return [
    {
      id: uid(), name: 'Arjun', reason: 'November rent', amount: 6000, color: '#b06bff', dueOn: addDays(t, 5), createdAt: Date.now(),
      repayments: [{ id: uid(), on: addDays(t, -6), amount: 2000 }],
    },
    { id: uid(), name: 'Gym', reason: 'Pending fees', amount: 1500, color: '#ff8a3d', dueOn: addDays(t, 1), createdAt: Date.now(), repayments: [] },
  ];
}

function sampleItems(): Item[] {
  const t = today();
  const [y, m] = t.split('-').map(Number);
  const day = (d: number, monthOffset = 0) => addMonths(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, monthOffset);
  const now = Date.now();
  const M = { every: 1, unit: 'month' as const };
  const Y = { every: 1, unit: 'year' as const };
  const base = { createdAt: now };
  return [
    { ...base, id: uid(), kind: 'sub', name: 'Netflix', brand: 'netflix', color: '#E50914', amount: 649, cycle: M, anchor: day(14, -8), category: 'Streaming' },
    { ...base, id: uid(), kind: 'sub', name: 'Spotify', brand: 'spotify', color: '#1ED760', amount: 139, cycle: M, anchor: day(6, -20), category: 'Music' },
    { ...base, id: uid(), kind: 'sub', name: 'YouTube Premium', brand: 'youtube', color: '#FF0000', amount: 149, cycle: M, anchor: day(22, -14), category: 'Streaming' },
    { ...base, id: uid(), kind: 'sub', name: 'ChatGPT', brand: 'chatgpt', color: '#10A37F', amount: 1999, cycle: M, anchor: day(9, -5), category: 'AI' },
    { ...base, id: uid(), kind: 'sub', name: 'Claude', brand: 'claude', color: '#D97757', amount: 1950, cycle: M, anchor: day(27, -3), category: 'AI' },
    { ...base, id: uid(), kind: 'sub', name: 'iCloud+', brand: 'icloud', color: '#3693F3', amount: 219, cycle: M, anchor: day(2, -30), category: 'Cloud' },
    { ...base, id: uid(), kind: 'sub', name: 'Prime Video', brand: 'prime', color: '#00A8E1', amount: 1499, cycle: Y, anchor: day(18, -9), category: 'Streaming' },
    { ...base, id: uid(), kind: 'sub', name: 'Duolingo', brand: 'duolingo', color: '#58CC02', amount: 3499, cycle: Y, anchor: day(new Date().getDate() + 1 > 28 ? 28 : new Date().getDate() + 1, -12), category: 'Learning' },
    { ...base, id: uid(), kind: 'sub', name: 'Figma', brand: 'figma', color: '#F24E1E', amount: 1250, cycle: M, anchor: day(11, -6), category: 'Design' },
    { ...base, id: uid(), kind: 'sub', name: 'Airtel', brand: 'airtel', color: '#E40000', amount: 499, cycle: M, anchor: day(25, -18), category: 'Telecom' },
    { ...base, id: uid(), kind: 'sub', name: 'Canva Pro', brand: 'canva', color: '#00C4CC', amount: 0, cycle: M, anchor: t, endsOn: addDays(t, 18), category: 'Design', note: 'Creator program' },
    {
      ...base, id: uid(), kind: 'emi', name: 'Home loan', brand: 'hdfc', color: '#004B8D', amount: 38_420, cycle: M,
      anchor: day(5, -42), loanType: 'Home', tenure: 240, paidBefore: 42, principal: 45_00_000, rate: 8.6, payments: [],
    },
    {
      ...base, id: uid(), kind: 'emi', name: 'Car loan', brand: 'icici', color: '#AE282E', amount: 14_870, cycle: M,
      anchor: day(10, -19), loanType: 'Car', tenure: 60, paidBefore: 19, principal: 7_00_000, rate: 9.2, payments: [],
    },
    {
      ...base, id: uid(), kind: 'emi', name: 'MacBook Pro', brand: 'applefin', color: '#000000', amount: 16_658, cycle: M,
      anchor: day(15, -3), loanType: 'Gadget', tenure: 12, paidBefore: 3, principal: 1_99_900, rate: 0, payments: [],
    },
  ];
}
