// Logos for brands without a built-in glyph, fetched from their website's icon.
//
// Google's favicon service returns the site's best icon (often the app icon).
// Unknown sites get a 16px globe, so anything smaller than MIN is treated as
// "no logo" and the tile falls back to a monogram.

import { useEffect, useState } from 'react';

const MIN = 44;
const KEY = 'bleu:logos';

export const faviconUrl = (domain: string) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;

/** Turns "Netflix.com", "https://www.kukufm.com/x" into "kukufm.com". Returns null for plain names. */
export function asDomain(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#\s]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s) ? s : null;
}

// domain -> usable? Remembered across visits so tiles don't flash a monogram first.
const known = new Map<string, boolean>(load());
const pending = new Map<string, Promise<boolean>>();
const listeners = new Set<() => void>();

function load(): [string, boolean][] {
  try {
    return Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}')) as [string, boolean][];
  } catch {
    return [];
  }
}

function save() {
  try {
    const obj = Object.fromEntries([...known].slice(-300));
    localStorage.setItem(KEY, JSON.stringify(obj));
  } catch {
    /* storage full or blocked: the in-memory cache still works */
  }
}

/** Loads the icon once and decides whether it is good enough to show. */
export function probe(domain: string): Promise<boolean> {
  if (known.has(domain)) return Promise.resolve(known.get(domain)!);
  let p = pending.get(domain);
  if (p) return p;
  p = new Promise<boolean>((resolve) => {
    const img = new Image();
    const done = (ok: boolean, remember: boolean) => {
      pending.delete(domain);
      if (remember) {
        known.set(domain, ok);
        save();
      }
      listeners.forEach((l) => l());
      resolve(ok);
    };
    img.onload = () => done(img.naturalWidth >= MIN, true);
    // A network failure (offline) is not remembered, so it is tried again later.
    img.onerror = () => done(false, navigator.onLine);
    img.src = faviconUrl(domain);
  });
  pending.set(domain, p);
  return p;
}

/** The icon URL once it is known to be good, otherwise null. */
export function useFavicon(domain?: string | null): string | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!domain || known.has(domain)) return;
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    probe(domain);
    return () => {
      listeners.delete(l);
    };
  }, [domain]);
  return domain && known.get(domain) ? faviconUrl(domain) : null;
}

export interface Suggestion {
  name: string;
  /** Website, for the favicon and for matching against the catalog */
  domain?: string;
  /** App Store icon URL; preferred over the favicon when present */
  icon?: string;
}

export const suggestionKey = (s: Suggestion) => s.icon ?? s.domain ?? s.name;

/**
 * Logos for a typed name, for the "add" grid. Two free, unauthenticated
 * sources: the App Store (sharp 512px app icons, which most Indian banks and
 * apps have) and Clearbit's company autocomplete (a domain for the favicon).
 * Any failure just means fewer suggestions.
 */
export async function suggest(query: string, signal: AbortSignal, country = 'in'): Promise<Suggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const typed = asDomain(q);
  const [apps, sites] = await Promise.all([appStore(q, country, signal), typed ? Promise.resolve([]) : clearbit(q, signal)]);
  if (signal.aborted) return [];

  const out: Suggestion[] = [...apps];
  const seen = new Set(apps.map((a) => a.domain).filter(Boolean));
  const add = (s: Suggestion) => {
    if (s.domain && seen.has(s.domain)) return;
    if (s.domain) seen.add(s.domain);
    out.push(s);
  };
  if (typed) add({ name: titleFrom(typed), domain: typed });
  sites.forEach(add);
  // Last resort: the name itself as a .com
  const slug = q.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!typed && slug.length >= 3) add({ name: titleCase(q), domain: `${slug}.com` });

  // Favicon-only suggestions need a usable icon to be worth showing.
  const ok = await Promise.all(out.map((s) => (s.icon ? true : probe(s.domain!))));
  if (signal.aborted) return [];
  return onePerName(out.filter((_, i) => ok[i]), country).slice(0, 4);
}

/**
 * Global companies come back once per country ("Home Credit" .kz, .vn, .co.id).
 * Keeps one per name: the App Store icon first, then the local site, then .com.
 */
function onePerName(list: Suggestion[], country: string): Suggestion[] {
  const rank = (s: Suggestion) =>
    s.icon ? 0 : s.domain?.endsWith(`.${country}`) ? 1 : s.domain?.endsWith('.com') ? 2 : 3;
  const best = new Map<string, Suggestion>();
  for (const s of list) {
    const k = s.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const cur = best.get(k);
    if (!cur || rank(s) < rank(cur)) best.set(k, s);
  }
  return list.filter((s) => [...best.values()].includes(s));
}

interface AppResult {
  trackName: string;
  sellerName?: string;
  sellerUrl?: string;
  artworkUrl512?: string;
}

async function appStore(q: string, country: string, signal: AbortSignal): Promise<Suggestion[]> {
  try {
    const url = `https://itunes.apple.com/search?entity=software&limit=10&country=${country}&term=${encodeURIComponent(q)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const { results } = (await res.json()) as { results: AppResult[] };
    // The search also returns popular apps that merely mention a word, so every
    // typed word has to appear in the app's name, its developer or its website.
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    return results
      .filter((r) => r.artworkUrl512 && words.every((w) => `${r.trackName} ${r.sellerName ?? ''} ${r.sellerUrl ?? ''}`.toLowerCase().includes(w)))
      .slice(0, 2)
      .map((r) => ({
        name: r.trackName.split(/\s[-–—|]\s|:\s/)[0].trim(),
        domain: (r.sellerUrl && asDomain(r.sellerUrl)) || undefined,
        icon: r.artworkUrl512!.replace(/\/[^/]+$/, '/256x256bb.jpg'),
      }));
  } catch {
    return [];
  }
}

async function clearbit(q: string, signal: AbortSignal): Promise<Suggestion[]> {
  try {
    const res = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(q)}`, { signal });
    if (!res.ok) return [];
    const rows = (await res.json()) as { name?: string; domain?: string }[];
    return rows.slice(0, 5).flatMap((r) => (r.name && r.domain ? [{ name: r.name, domain: r.domain.toLowerCase() }] : []));
  } catch {
    return [];
  }
}

export const titleCase = (s: string) => s.trim().replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

function titleFrom(domain: string) {
  const base = domain.split('.')[0];
  return base.charAt(0).toUpperCase() + base.slice(1);
}
