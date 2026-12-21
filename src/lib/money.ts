import { CURRENCIES } from './model';
import { useStore } from './store';

const cache = new Map<string, Intl.NumberFormat>();

function fmt(currency: string, decimals: number) {
  const key = currency + decimals;
  let f = cache.get(key);
  if (!f) {
    const locale = CURRENCIES.find((c) => c.code === currency)?.locale ?? 'en-IN';
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    cache.set(key, f);
  }
  return f;
}

const hasFraction = (n: number) => Math.abs(n - Math.round(n)) > 0.004;

export function money(n: number, currency: string, opts: { exact?: boolean } = {}): string {
  const d = opts.exact || hasFraction(n) ? 2 : 0;
  return fmt(currency, d).format(n);
}

/** Splits into symbol / whole / fraction so the hero number can style each part. */
export function moneyParts(n: number, currency: string) {
  const parts = fmt(currency, 2).formatToParts(n);
  let symbol = '';
  let whole = '';
  let fraction = '';
  let decimal = '.';
  for (const p of parts) {
    if (p.type === 'currency') symbol = p.value;
    else if (p.type === 'integer' || p.type === 'group') whole += p.value;
    else if (p.type === 'fraction') fraction = p.value;
    else if (p.type === 'decimal') decimal = p.value;
  }
  return { symbol, whole, fraction, decimal, symbolFirst: parts[0]?.type === 'currency' || parts[1]?.type === 'currency' };
}

export function currencySymbol(currency: string) {
  return moneyParts(0, currency).symbol;
}

/** Compact for tight spots: ₹45.2L, $12.4K */
export function compact(n: number, currency: string): string {
  if (currency === 'INR') {
    const sym = '₹';
    if (n >= 1e7) return `${sym}${trim(n / 1e7)}Cr`;
    if (n >= 1e5) return `${sym}${trim(n / 1e5)}L`;
    if (n >= 1e3) return `${sym}${trim(n / 1e3)}K`;
    return money(n, currency);
  }
  const sym = currencySymbol(currency);
  if (n >= 1e6) return `${sym}${trim(n / 1e6)}M`;
  if (n >= 1e3) return `${sym}${trim(n / 1e3)}K`;
  return money(n, currency);
}

const trim = (n: number) => (n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ''));

export function useCurrency() {
  return useStore((s) => s.settings.currency);
}
