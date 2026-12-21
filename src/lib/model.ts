import type { Category, Kind, LoanType } from './catalog';
import type { Cycle, ISODate } from './date';

export interface Payment {
  /** Installment index this payment covers (EMIs) */
  index: number;
  /** Day it was recorded as paid */
  paidOn: ISODate;
  amount: number;
  source: 'manual' | 'shortcut';
}

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  brand?: string;
  color: string;
  amount: number;
  cycle: Cycle;
  /** Subscriptions: first billing date. EMIs: due date of installment #1. */
  anchor: ISODate;
  /** Intended day of month for monthly/yearly items, so a 31st survives short months */
  day?: number;
  category?: Category;
  note?: string;
  paused?: boolean;
  createdAt: number;
  /** Website used to fetch the logo when there is no built-in glyph */
  domain?: string;
  /** App icon URL (App Store) for custom items; preferred over the website's icon */
  icon?: string;
  /** Subscriptions: last day of access. No charges on or after it. */
  endsOn?: ISODate;

  // EMI only
  loanType?: LoanType;
  tenure?: number;
  /** Installments already paid before the loan was added to Bleu */
  paidBefore?: number;
  principal?: number;
  rate?: number;
  /** No-cost EMI: the interest is waived, so the installments add up to the price */
  noCost?: boolean;
  payments?: Payment[];
}

export interface Repayment {
  id: string;
  on: ISODate;
  amount: number;
}

/** Money the person owes someone: a friend for rent, gym fees, a shop… */
export interface Debt {
  id: string;
  /** Who or what it's owed to */
  name: string;
  /** What it's for: "November rent" */
  reason?: string;
  /** The full amount owed */
  amount: number;
  color: string;
  /** Pay by this day */
  dueOn?: ISODate;
  repayments: Repayment[];
  createdAt: number;
}

export interface Settings {
  currency: string;
  /** Show a reminder this many days ahead */
  remindDays: number;
}

export interface State {
  version: 1;
  items: Item[];
  /** Kept apart from items so subscriptions and EMIs are untouched by them */
  debts: Debt[];
  settings: Settings;
}

export const CURRENCIES: { code: string; locale: string }[] = [
  { code: 'INR', locale: 'en-IN' },
  { code: 'USD', locale: 'en-US' },
  { code: 'EUR', locale: 'en-IE' },
  { code: 'GBP', locale: 'en-GB' },
  { code: 'AED', locale: 'en-AE' },
  { code: 'SAR', locale: 'en-SA' },
  { code: 'SGD', locale: 'en-SG' },
  { code: 'AUD', locale: 'en-AU' },
  { code: 'CAD', locale: 'en-CA' },
  { code: 'JPY', locale: 'ja-JP' },
];
