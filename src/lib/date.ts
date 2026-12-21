// All dates are local calendar days stored as "YYYY-MM-DD". Arithmetic goes
// through a UTC day number so time zones and DST never shift a due date.

export type ISODate = string;
export type CycleUnit = 'day' | 'week' | 'month' | 'year';
export interface Cycle {
  every: number;
  unit: CycleUnit;
}

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = 86_400_000;

export function parts(d: ISODate): [number, number, number] {
  const [y, m, dd] = d.split('-').map(Number);
  return [y, m, dd];
}

export function make(y: number, m: number, d: number): ISODate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function toDays(d: ISODate): number {
  const [y, m, dd] = parts(d);
  return Math.round(Date.UTC(y, m - 1, dd) / DAY);
}

export function fromDays(n: number): ISODate {
  const dt = new Date(n * DAY);
  return make(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function today(): ISODate {
  const d = new Date();
  return make(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromDays(toDays(d) + n);
}

/** Adds months keeping the anchor day, clamped to the month's length (31 Jan + 1 = 28/29 Feb). */
export function addMonths(d: ISODate, n: number, day?: number): ISODate {
  const [y, m, d0] = parts(d);
  const dd = day ?? d0;
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12 + 1;
  return make(ny, nm, Math.min(dd, daysInMonth(ny, nm)));
}

export function diffDays(a: ISODate, b: ISODate): number {
  return toDays(a) - toDays(b);
}

/** k-th occurrence counted from the anchor, never chained, so month clamping never drifts. */
export function occurrence(anchor: ISODate, c: Cycle, k: number, day?: number): ISODate {
  switch (c.unit) {
    case 'day':
      return addDays(anchor, k * c.every);
    case 'week':
      return addDays(anchor, k * 7 * c.every);
    case 'month':
      return addMonths(anchor, k * c.every, day);
    case 'year':
      return addMonths(anchor, k * 12 * c.every, day);
  }
}

/** Smallest k with occurrence(k) >= date. Can be negative when the date is before the anchor. */
export function indexOnOrAfter(anchor: ISODate, c: Cycle, date: ISODate, day?: number): number {
  let k: number;
  if (c.unit === 'day' || c.unit === 'week') {
    const step = c.every * (c.unit === 'week' ? 7 : 1);
    k = Math.ceil(diffDays(date, anchor) / step);
  } else {
    const [ay, am] = parts(anchor);
    const [dy, dm] = parts(date);
    const months = (dy - ay) * 12 + (dm - am);
    const step = c.every * (c.unit === 'year' ? 12 : 1);
    k = Math.floor(months / step);
  }
  while (occurrence(anchor, c, k, day) < date) k++;
  while (occurrence(anchor, c, k - 1, day) >= date) k--;
  return k;
}

export function monthStart(d: ISODate): ISODate {
  const [y, m] = parts(d);
  return make(y, m, 1);
}

export function monthEnd(d: ISODate): ISODate {
  const [y, m] = parts(d);
  return make(y, m, daysInMonth(y, m));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = MONTHS.map((m) => m.slice(0, 3));
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const monthName = (d: ISODate) => MONTHS[parts(d)[1] - 1];
export const weekday = (d: ISODate) => WEEK[new Date(toDays(d) * DAY).getUTCDay()];
export const weekdayIndex = (d: ISODate) => new Date(toDays(d) * DAY).getUTCDay();

export function shortDate(d: ISODate, withYear = false): string {
  const [y, m, dd] = parts(d);
  return `${dd} ${MON[m - 1]}${withYear ? ` ${y}` : ''}`;
}

export function monthYear(d: ISODate, short = false): string {
  const [y, m] = parts(d);
  return `${short ? MON[m - 1] : MONTHS[m - 1]} ${y}`;
}

/** "Today", "Tomorrow", "In 5 days", "3 days late" */
export function relative(d: ISODate, from: ISODate = today()): string {
  const n = diffDays(d, from);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days late`;
  if (n < 14) return `In ${n} days`;
  return shortDate(d, parts(d)[0] !== parts(from)[0]);
}

export function cycleLabel(c: Cycle): string {
  if (c.every === 1) return { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[c.unit];
  if (c.unit === 'month' && c.every === 3) return 'Quarterly';
  if (c.unit === 'month' && c.every === 6) return 'Half-yearly';
  return `Every ${c.every} ${c.unit}s`;
}

/** Factor that converts one charge into an average monthly cost. */
export function perMonth(c: Cycle): number {
  switch (c.unit) {
    case 'day':
      return 365 / 12 / c.every;
    case 'week':
      return 52 / 12 / c.every;
    case 'month':
      return 1 / c.every;
    case 'year':
      return 1 / (12 * c.every);
  }
}
