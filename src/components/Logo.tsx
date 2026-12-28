import { useState } from 'react';
import { brandByKey, luminance, tintOf } from '../lib/catalog';
import { useFavicon } from '../lib/logos';
import type { Item } from '../lib/model';

interface Props {
  item?: Pick<Item, 'brand' | 'color' | 'name' | 'domain' | 'icon'>;
  brandKey?: string;
  name?: string;
  color?: string;
  /** Website to take the logo from when there is no glyph */
  domain?: string;
  /** App icon URL, preferred over the website's icon */
  icon?: string;
  size?: number;
  className?: string;
}

/**
 * App-icon style tile. In order of preference: the brand glyph, its App Store
 * icon, the icon from its website, a monogram.
 */
export function Logo({ item, brandKey, name, color, domain, icon: iconUrl, size = 40, className = '' }: Props) {
  const key = item?.brand ?? brandKey;
  const brand = key ? brandByKey.get(key) : undefined;
  const hex = color ?? item?.color ?? brand?.hex ?? '#9aa3b5';
  const label = name ?? item?.name ?? brand?.name ?? '?';
  const glyph = !!(brand?.path || brand?.marks);
  const site = glyph ? null : (domain ?? item?.domain ?? brand?.domain ?? null);
  const app = glyph ? null : (iconUrl ?? item?.icon ?? null);
  const [broken, setBroken] = useState<string | null>(null);
  const favicon = useFavicon(app && broken !== app ? null : site);
  const icon = app && broken !== app ? app : favicon;
  const dark = luminance(hex) < 0.02;
  const bg = dark ? '#16181d' : hex;
  const fg = luminance(bg) > 0.45 ? 'rgba(0,0,0,.82)' : '#fff';
  const tint = tintOf(hex, brand?.tint);
  const radius = size * 0.3;

  if (icon) {
    return (
      <span
        className={`logo logo-img ${className}`}
        style={{ width: size, height: size, borderRadius: radius, boxShadow: `0 6px 18px -6px ${tint}88, inset 0 0 0 1px rgba(255,255,255,.1)`, ['--tint' as never]: tint }}
        aria-hidden
      >
        <img src={icon} alt="" width={size} height={size} draggable={false} referrerPolicy="no-referrer" onError={() => icon === app && setBroken(app)} />
      </span>
    );
  }

  return (
    <span
      className={`logo ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `linear-gradient(160deg, color-mix(in oklab, ${bg} 82%, white) 0%, ${bg} 55%, color-mix(in oklab, ${bg} 80%, black) 100%)`,
        boxShadow: dark ? `inset 0 0 0 1px rgba(255,255,255,.12)` : `0 6px 18px -6px ${tint}88`,
      }}
      aria-hidden
    >
      {brand && glyph ? (
        <svg viewBox={brand.box ?? '0 0 24 24'} width={size * 0.52} height={size * 0.52} fill={fg} fillRule={brand.evenodd ? 'evenodd' : undefined}>
          {brand.marks ? brand.marks.map((m, i) => <path key={i} d={m.path} fill={m.fill} />) : <path d={brand.path} />}
        </svg>
      ) : (
        <span className="logo-mono" style={{ color: fg, fontSize: size * 0.42 }}>
          {monogram(label)}
        </span>
      )}
    </span>
  );
}

function monogram(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/);
  if (!words[0]) return '·';
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
