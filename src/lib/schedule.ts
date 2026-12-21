import { addDays, addMonths, diffDays, indexOnOrAfter, monthEnd, monthStart, occurrence, perMonth, today, type ISODate } from './date';
import type { Item } from './model';

const MONTHLY = { every: 1, unit: 'month' as const };

export interface Due {
  item: Item;
  date: ISODate;
  /** Installment index for EMIs, occurrence index for subscriptions */
  index: number;
  amount: number;
  paid: boolean;
  overdue: boolean;
  /** An end date rather than a charge */
  ends?: boolean;
}

export const isEmi = (i: Item) => i.kind === 'emi';

export function paidCount(i: Item): number {
  return (i.paidBefore ?? 0) + (i.payments?.length ?? 0);
}

export function remainingCount(i: Item): number {
  return Math.max(0, (i.tenure ?? 0) - paidCount(i));
}

export function isClosed(i: Item): boolean {
  return isEmi(i) && remainingCount(i) === 0;
}

/** A subscription that costs nothing, tracked for its end date. */
export const isFree = (i: Item) => !isEmi(i) && i.amount === 0;

/** A subscription whose end date has passed. */
export function isEnded(i: Item, now: ISODate = today()): boolean {
  return !isEmi(i) && !!i.endsOn && i.endsOn < now;
}

// Takes only the item so it can be passed straight to Array.filter.
export function isActive(i: Item): boolean {
  return !i.paused && !isClosed(i) && !isEnded(i);
}

/** Subscription end dates inside [from, to], as calendar events. */
export function endsBetween(items: Item[], from: ISODate, to: ISODate, now: ISODate = today()): Due[] {
  return items
    .filter((i) => !isEmi(i) && !i.paused && i.endsOn && i.endsOn >= from && i.endsOn <= to)
    .map((i) => ({ item: i, date: i.endsOn!, index: -1, amount: 0, paid: i.endsOn! < now, overdue: false, ends: true }));
}

/** Next charge for a subscription, or the next unpaid installment for an EMI. */
export function nextDue(i: Item, now: ISODate = today()): Due | null {
  if (!isActive(i)) return null;
  if (isEmi(i)) {
    const k = paidCount(i);
    const date = occurrence(i.anchor, MONTHLY, k, i.day);
    return { item: i, date, index: k, amount: i.amount, paid: false, overdue: date < now };
  }
  if (isFree(i)) return null;
  const k = Math.max(0, indexOnOrAfter(i.anchor, i.cycle, now, i.day));
  const date = occurrence(i.anchor, i.cycle, k, i.day);
  if (i.endsOn && date >= i.endsOn) return null;
  return { item: i, date, index: k, amount: i.amount, paid: false, overdue: false };
}

/** Every charge that falls inside [from, to], with paid state. */
export function dueBetween(items: Item[], from: ISODate, to: ISODate, now: ISODate = today()): Due[] {
  const out: Due[] = [];
  for (const i of items) {
    if (isEmi(i)) {
      const paid = paidCount(i);
      let k = Math.max(0, indexOnOrAfter(i.anchor, MONTHLY, from, i.day));
      for (; k < (i.tenure ?? 0); k++) {
        const date = occurrence(i.anchor, MONTHLY, k, i.day);
        if (date > to) break;
        const isPaid = k < paid;
        if (i.paused && !isPaid) continue;
        out.push({ item: i, date, index: k, amount: i.amount, paid: isPaid, overdue: !isPaid && date < now });
      }
    } else {
      if (i.paused || isFree(i)) continue;
      let k = Math.max(0, indexOnOrAfter(i.anchor, i.cycle, from, i.day));
      for (;;) {
        const date = occurrence(i.anchor, i.cycle, k, i.day);
        if (date > to || (i.endsOn && date >= i.endsOn)) break;
        // Subscriptions renew on their own: anything before today counts as charged.
        out.push({ item: i, date, index: k, amount: i.amount, paid: date < now, overdue: false });
        k++;
      }
    }
  }
  return out.sort((a, b) => (a.date === b.date ? b.amount - a.amount : a.date < b.date ? -1 : 1));
}

export function monthSummary(items: Item[], month: ISODate, now: ISODate = today()) {
  const dues = dueBetween(items, monthStart(month), monthEnd(month), now);
  const total = dues.reduce((s, d) => s + d.amount, 0);
  const paid = dues.filter((d) => d.paid).reduce((s, d) => s + d.amount, 0);
  return { dues, total, paid, left: total - paid };
}

export function overdue(items: Item[], now: ISODate = today()): Due[] {
  return items
    .filter((i) => isEmi(i) && isActive(i))
    .map((i) => nextDue(i, now)!)
    .filter((d) => d.overdue);
}

export function upcoming(items: Item[], now: ISODate = today(), limit = 8): Due[] {
  const charges = items.map((i) => nextDue(i, now)).filter((d): d is Due => !!d);
  // End dates in the next 45 days show up next to the charges.
  const ends = endsBetween(items, now, addDays(now, 45), now);
  return [...charges, ...ends]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amount - a.amount))
    .slice(0, limit);
}

export function monthlyCost(i: Item): number {
  if (!isActive(i)) return 0;
  return isEmi(i) ? i.amount : i.amount * perMonth(i.cycle);
}

export function daysUntil(d: ISODate, now: ISODate = today()) {
  return diffDays(d, now);
}

// ---------- Loans ----------

/** Standard reducing-balance EMI. rate is annual percent. */
export function emiFor(principal: number, rate: number, months: number): number {
  if (!principal || !months) return 0;
  const r = rate / 1200;
  if (r === 0) return principal / months;
  const f = (1 + r) ** months;
  return (principal * r * f) / (f - 1);
}

/** Outstanding principal after k installments, when principal and rate are known. */
export function balanceAfter(i: Item, k: number): number | null {
  if (!i.principal || i.rate == null) return null;
  const r = i.rate / 1200;
  if (r === 0) return Math.max(0, i.principal - i.amount * k);
  const f = (1 + r) ** k;
  return Math.max(0, i.principal * f - (i.amount * (f - 1)) / r);
}

export function loanStats(i: Item) {
  const paid = paidCount(i);
  const tenure = i.tenure ?? 0;
  const left = Math.max(0, tenure - paid);
  const outstanding = balanceAfter(i, paid);
  const lastDate = tenure > 0 ? occurrence(i.anchor, MONTHLY, tenure - 1, i.day) : i.anchor;
  return {
    paid,
    tenure,
    left,
    progress: tenure ? paid / tenure : 0,
    /** What is still to be paid in installments */
    remainingAmount: left * i.amount,
    /** Principal still owed, when principal + rate are known */
    outstanding,
    totalInterest: i.principal ? i.amount * tenure - i.principal : null,
    lastDate,
  };
}

/** The date all running loans are finished. */
export function debtFreeDate(items: Item[]): ISODate | null {
  const loans = items.filter((i) => isEmi(i) && !isClosed(i));
  if (!loans.length) return null;
  return loans.map((i) => loanStats(i).lastDate).sort().at(-1)!;
}

export function monthsBetween(a: ISODate, b: ISODate): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

/** Date of occurrence k for an item (installment k for EMIs). */
export function dateOf(i: Item, k: number): ISODate {
  return occurrence(i.anchor, isEmi(i) ? MONTHLY : i.cycle, k, i.day);
}

/**
 * Builds the anchor from the date the user knows (the next charge).
 * EMIs: installment number `index` falls on `next`.
 * Subscriptions: walked back about a year so recent months show the charge too.
 */
export function anchorFrom(next: ISODate, cycle: { every: number; unit: 'day' | 'week' | 'month' | 'year' }, index: number, day: number): ISODate {
  return occurrence(next, cycle, -index, day);
}

export function backfillCount(cycle: { every: number; unit: 'day' | 'week' | 'month' | 'year' }): number {
  return Math.max(0, Math.floor(12 * perMonth(cycle)));
}

export { addMonths };
