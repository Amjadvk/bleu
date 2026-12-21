// Logos for the widget feed: the same tile the app shows, as a 128 px PNG.
//
// The app sends a recipe with each feed item (brand glyph and colours, App Store
// icon, or website). Only recipes the feed's owner published are registered, so
// this never fetches an address a stranger picks. Sources are fetched by the
// Worker, drawn with resvg and kept in D1, so widgets never leave this host.

import { initWasm, Resvg } from '@resvg/resvg-wasm';
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm';

export const SIZE = 128;
/** Website icons smaller than this are Google's generic globe; the app shows a monogram then. */
const MIN_FAVICON = 44;
const MAX_SOURCE = 2_000_000;

export type LogoSpec =
  | { glyph: { box: string; paths: { d: string; fill?: string }[]; evenodd?: boolean }; bg: string; fg: 'light' | 'dark' }
  | { icon: string }
  | { domain: string };

const HEX = /^#[0-9a-f]{6}$/i;
const FILL = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
const PATH = /^[0-9a-z .,+\-]+$/i;
const BOX = /^-?[0-9.]+( -?[0-9.]+){3}$/;
const APP_ICON = /^https:\/\/is\d+-ssl\.mzstatic\.com\/image\/thumb\/[\w\-./%]+\.(jpg|png|webp)$/;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

/** A clean copy of the recipe, or null if anything about it is off. */
export function cleanSpec(v: unknown): LogoSpec | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  if (typeof x.icon === 'string') return APP_ICON.test(x.icon) && x.icon.length < 500 ? { icon: x.icon } : null;
  if (typeof x.domain === 'string') return DOMAIN.test(x.domain) && x.domain.length < 100 ? { domain: x.domain } : null;
  const g = x.glyph as Record<string, unknown> | undefined;
  if (!g || typeof x.bg !== 'string' || !HEX.test(x.bg) || (x.fg !== 'light' && x.fg !== 'dark')) return null;
  if (typeof g.box !== 'string' || !BOX.test(g.box) || !Array.isArray(g.paths) || !g.paths.length || g.paths.length > 12) return null;
  const paths: { d: string; fill?: string }[] = [];
  let size = 0;
  for (const p of g.paths as Record<string, unknown>[]) {
    if (!p || typeof p.d !== 'string' || !PATH.test(p.d)) return null;
    if (p.fill !== undefined && (typeof p.fill !== 'string' || !FILL.test(p.fill))) return null;
    size += p.d.length;
    paths.push(p.fill ? { d: p.d, fill: p.fill } : { d: p.d });
  }
  if (size > 40_000) return null;
  return { glyph: { box: g.box, paths, ...(g.evenodd === true ? { evenodd: true } : {}) }, bg: x.bg, fg: x.fg };
}

/** Stable, readable id: the item's name plus a hash of how its logo is drawn. */
export async function slugFor(name: string, spec: LogoSpec): Promise<string> {
  const base =
    name
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '') || 'logo';
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(spec))));
  return `${base}-${Array.from(d.slice(0, 5), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

let ready: Promise<void> | null = null;

/**
 * Draws the logo. Returns null when the source has no usable logo (the app would
 * show a monogram); throws when the source couldn't be reached, so it is tried again.
 */
export async function renderLogo(spec: LogoSpec): Promise<Uint8Array | null> {
  let svg: string;
  if ('glyph' in spec) {
    svg = glyphTile(spec);
  } else {
    const url =
      'icon' in spec ? spec.icon : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(spec.domain)}&sz=128`;
    const res = await fetch(url, { headers: { accept: 'image/png,image/jpeg,image/webp,image/gif' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`logo source ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_SOURCE) return null;
    const info = sniff(bytes);
    if (!info) return null;
    if ('domain' in spec && Math.min(info.w, info.h) < MIN_FAVICON) return null;
    // Like the app: the image fills the tile on a light backdrop.
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
      `<rect width="${SIZE}" height="${SIZE}" fill="#f4f5f7"/>` +
      `<image width="${SIZE}" height="${SIZE}" preserveAspectRatio="xMidYMid slice" href="data:${info.type};base64,${b64(bytes)}"/></svg>`;
  }
  ready ??= initWasm(resvgWasm).catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: SIZE }, font: { loadSystemFonts: false } });
  try {
    const img = r.render();
    try {
      return img.asPng();
    } finally {
      img.free();
    }
  } finally {
    r.free();
  }
}

/** The brand glyph on its colour, as <Logo> draws it: a 160° gradient, glyph at 52%. */
function glyphTile(s: Extract<LogoSpec, { glyph: unknown }>): string {
  const light = mix(s.bg, 255, 0.18);
  const dark = mix(s.bg, 0, 0.2);
  const fg = s.fg === 'dark' ? 'fill="#000" fill-opacity=".82"' : 'fill="#fff"';
  const g = SIZE * 0.52;
  const at = (SIZE - g) / 2;
  const rule = s.glyph.evenodd ? ' fill-rule="evenodd"' : '';
  const paths = s.glyph.paths.map((p) => `<path d="${p.d}"${p.fill ? ` fill="${p.fill}"` : ''}/>`).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
    // CSS 160deg on a square: the gradient line runs from just above the top-left third to below the bottom-right third.
    `<defs><linearGradient id="g" x1=".281" y1="-.102" x2=".719" y2="1.102">` +
    `<stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${s.bg}"/><stop offset="1" stop-color="${dark}"/>` +
    `</linearGradient></defs><rect width="${SIZE}" height="${SIZE}" fill="url(#g)"/>` +
    `<svg x="${at}" y="${at}" width="${g}" height="${g}" viewBox="${s.glyph.box}"><g ${fg}${rule}>${paths}</g></svg></svg>`
  );
}

function mix(hex: string, to: number, t: number) {
  const n = parseInt(hex.slice(1), 16);
  return (
    '#' +
    [16, 8, 0]
      .map((sh) => Math.round(((n >> sh) & 255) * (1 - t) + to * t))
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Image type and size from the first bytes; null for anything resvg can't draw. */
function sniff(b: Uint8Array): { type: string; w: number; h: number } | null {
  const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: 'image/png', w: u32(16), h: u32(20) };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { type: 'image/gif', w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
        return { type: 'image/jpeg', h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + len;
    }
    return null;
  }
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') {
    // Size isn't needed for App Store icons, which are the only WebP source; report it as large.
    return { type: 'image/webp', w: SIZE, h: SIZE };
  }
  return null;
}

function b64(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
