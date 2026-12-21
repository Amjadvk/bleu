// The recipe for an item's logo, sent with the widget feed so the Worker can
// draw the same tile the app shows as a PNG. Follows <Logo>'s order: the
// brand glyph, the App Store icon, the website's icon. Null means the app
// shows a monogram, so there is no logo.

import { brandByKey, luminance } from './catalog';
import type { Item } from './model';

export type LogoSpec =
  | { glyph: { box: string; paths: { d: string; fill?: string }[]; evenodd?: boolean }; bg: string; fg: 'light' | 'dark' }
  | { icon: string }
  | { domain: string };

const HEX = /^#[0-9a-f]{6}$/i;

export function logoSpec(item: Pick<Item, 'brand' | 'color' | 'domain' | 'icon'>): LogoSpec | null {
  const brand = item.brand ? brandByKey.get(item.brand) : undefined;
  if (brand && (brand.path || brand.marks)) {
    const hex = HEX.test(item.color ?? '') ? item.color! : brand.hex;
    const bg = luminance(hex) < 0.02 ? '#16181d' : hex;
    const paths = brand.marks ? brand.marks.map((m) => ({ d: m.path, fill: m.fill })) : [{ d: brand.path! }];
    return {
      glyph: { box: brand.box ?? '0 0 24 24', paths, ...(brand.evenodd ? { evenodd: true } : {}) },
      bg,
      fg: luminance(bg) > 0.45 ? 'dark' : 'light',
    };
  }
  if (item.icon) return { icon: item.icon };
  // The Worker applies the app's size check and leaves out icons that are too small.
  const site = item.domain ?? brand?.domain;
  return site ? { domain: site } : null;
}
