// Entry point for iOS Shortcuts (phase 2 groundwork).
//
// A Shortcuts automation on "Message received" can open:
//   https://<bleu-host>/#/hook?sms=<the message text>
//   https://<bleu-host>/#/hook?paid=<loan name or lender>&amount=<number>
// Bleu reads the debit amount out of the SMS, finds the matching running EMI
// and marks its next installment paid.

import { brandByKey } from './catalog';
import type { Item } from './model';
import { diffDays, today } from './date';
import { isActive, isEmi, nextDue } from './schedule';
import { actions, getState } from './store';

const AMOUNT = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:rs\.?|inr|₹)/gi;
const DEBIT = /debit|debited|deducted|paid|emi|auto[- ]?debit|nach|ecs|si\b|withdrawn|spent/i;
const CREDIT_ONLY = /credited|received|refund/i;

export function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const raw = (m[1] ?? m[2] ?? '').replace(/,/g, '');
    const n = Number(raw);
    if (n > 0) out.push(n);
  }
  return out;
}

function words(i: Item): string[] {
  const brand = i.brand ? brandByKey.get(i.brand) : undefined;
  return [i.name, brand?.name, brand?.keywords, i.loanType]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !['bank', 'loan', 'the', 'emi'].includes(w));
}

export interface Match {
  item: Item;
  amount: number;
}

export function matchSms(text: string): Match | null {
  if (!DEBIT.test(text) || (CREDIT_ONLY.test(text) && !/debit/i.test(text))) return null;
  const amounts = amountsIn(text);
  const lower = text.toLowerCase();
  const loans = getState().items.filter((i) => isEmi(i) && isActive(i));
  let best: { item: Item; amount: number; score: number } | null = null;
  for (const item of loans) {
    let score = 0;
    const exact = amounts.find((a) => Math.abs(a - item.amount) <= 1);
    if (exact) score += 3;
    if (words(item).some((w) => lower.includes(w))) score += 2;
    if (score >= 3 && (!best || score > best.score)) best = { item, amount: exact ?? item.amount, score };
  }
  return best ? { item: best.item, amount: best.amount } : null;
}

export function matchQuery(q: string, amount?: number): Match | null {
  const s = q.toLowerCase();
  const loans = getState().items.filter((i) => isEmi(i) && isActive(i));
  const hit =
    loans.find((i) => i.name.toLowerCase() === s) ??
    loans.find((i) => words(i).some((w) => s.includes(w) || w.includes(s))) ??
    (amount ? loans.find((i) => Math.abs(i.amount - amount) <= 1) : undefined);
  return hit ? { item: hit, amount: amount ?? hit.amount } : null;
}

/** Reads #/hook?… from the URL. Returns a message for the toast, or null when there is no hook. */
export function runHook(hash: string): { ok: boolean; text: string; id?: string } | null {
  if (!hash.startsWith('#/hook')) return null;
  const params = new URLSearchParams(hash.split('?')[1] ?? '');
  const sms = params.get('sms');
  const paid = params.get('paid');
  const amount = params.get('amount') ? Number(params.get('amount')) : undefined;
  const m = sms ? matchSms(sms) : paid ? matchQuery(paid, amount) : null;
  if (!m) return { ok: false, text: 'No matching EMI' };
  // Banks often send two messages for one debit: never let the second one pay next month.
  const due = nextDue(m.item);
  if (due && diffDays(due.date, today()) > 10) return { ok: false, text: `${m.item.name} is already paid for this month` };
  const p = actions.markPaid(m.item.id, 'shortcut', m.amount);
  if (!p) return { ok: false, text: `${m.item.name} is already settled` };
  return { ok: true, text: `${m.item.name} marked paid`, id: m.item.id };
}
