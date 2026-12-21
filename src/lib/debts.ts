import { diffDays, shortDate, today } from './date';
import type { Debt } from './model';

export const paidOf = (d: Debt) => d.repayments.reduce((s, r) => s + r.amount, 0);
/** What's still to pay, never below zero */
export const leftOf = (d: Debt) => Math.max(0, Math.round((d.amount - paidOf(d)) * 100) / 100);
export const isSettled = (d: Debt) => leftOf(d) === 0;

/** The day it was fully paid, if it is */
export function settledOn(d: Debt): string | undefined {
  if (!isSettled(d) || !d.repayments.length) return undefined;
  return d.repayments.reduce((a, r) => (r.on > a ? r.on : a), d.repayments[0].on);
}

/** "Due tomorrow", "Overdue · 2 Dec", "Settled"; warn when it's close or late. */
export function debtStatus(d: Debt): { text: string; warn: boolean } {
  if (isSettled(d)) return { text: 'Settled', warn: false };
  if (!d.dueOn) return { text: 'No due date', warn: false };
  const n = diffDays(d.dueOn, today());
  if (n < 0) return { text: `Overdue · ${shortDate(d.dueOn)}`, warn: true };
  if (n === 0) return { text: 'Due today', warn: true };
  if (n === 1) return { text: 'Due tomorrow', warn: true };
  if (n < 14) return { text: `Due in ${n} days`, warn: n <= 3 };
  return { text: `Due ${shortDate(d.dueOn)}`, warn: false };
}

/** Open first (soonest due, then undated), settled last. */
export function sortDebts(xs: Debt[]): Debt[] {
  return [...xs].sort((a, b) => {
    const sa = isSettled(a);
    const sb = isSettled(b);
    if (sa !== sb) return sa ? 1 : -1;
    if (sa) return (settledOn(b) ?? '').localeCompare(settledOn(a) ?? '');
    return (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.createdAt - b.createdAt;
  });
}

/** Open debts due within three days, or late */
export const urgentDebts = (xs: Debt[]) =>
  xs.filter((d) => !isSettled(d) && d.dueOn && diffDays(d.dueOn, today()) <= 3).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!));
