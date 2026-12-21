import {
  siNetflix, siSpotify, siYoutube, siYoutubemusic, siApplemusic, siAppletv, siIcloud, siApplearcade, siApple,
  siGoogledrive, siClaude, siFigma, siNotion, siDuolingo, siGithub, siDropbox, siPlaystation, siSwiggy,
  siZomato, siAudible, siX, siDiscord, siZoom, siMedium, siTwitch, siCrunchyroll, siHbomax, siParamountplus,
  siDeezer, siSoundcloud, si1password, siBitwarden, siNordvpn, siExpressvpn, siProton, siPerplexity, siCursor,
  siGooglegemini, siGrammarly, siHeadspace, siStrava, siUber, siAirtel, siJio, siHdfcbank, siIcicibank,
  siAxisbank, siSteam, siTodoist, siRaycast, siSetapp, siFramer, siElevenlabs, siTelegram, siCoursera,
  siUdemy, siMubi, siTidal, siEvernote, siPatreon, siVercel, siReplit, siWebflow, siSupabase, siTinder,
} from 'simple-icons';
import { BAJAJ, IDFC, KOTAK, SBI, TATA } from './marks';

export type Kind = 'sub' | 'emi';

export const CATEGORIES = [
  'Streaming', 'Music', 'AI', 'Productivity', 'Cloud', 'Design', 'Gaming', 'Fitness',
  'Learning', 'Food', 'Telecom', 'News', 'Dev', 'Other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const LOAN_TYPES = ['Home', 'Car', 'Bike', 'Personal', 'Education', 'Gadget', 'Credit card', 'Gold', 'Other'] as const;
export type LoanType = (typeof LOAN_TYPES)[number];

export interface Brand {
  key: string;
  name: string;
  /** Official brand colour. */
  hex: string;
  /** Colour used for gradients; differs from hex when the brand colour is black or near-black. */
  tint?: string;
  path?: string;
  /** viewBox for path/marks that are not on simple-icons' 24×24 grid */
  box?: string;
  evenodd?: boolean;
  /** Multi-colour mark, drawn instead of path */
  marks?: { fill: string; path: string }[];
  /** Website whose icon is used when there is no glyph */
  domain?: string;
  category?: Category;
  kind: Kind;
  keywords?: string;
}

type Icon = { path: string; hex: string };
const b = (key: string, name: string, icon: Icon | string, rest: Partial<Brand> = {}): Brand => {
  const isIcon = typeof icon !== 'string';
  return {
    key,
    name,
    hex: '#' + (isIcon ? icon.hex : icon).replace('#', ''),
    path: isIcon ? icon.path : undefined,
    kind: 'sub',
    ...rest,
  };
};

export const BRANDS: Brand[] = [
  // Streaming
  b('netflix', 'Netflix', siNetflix, { category: 'Streaming' }),
  b('prime', 'Prime Video', '#00A8E1', { domain: 'primevideo.com', category: 'Streaming', keywords: 'amazon prime' }),
  b('hotstar', 'JioHotstar', '#1F3FE0', { domain: 'hotstar.com', tint: '#3157ff', category: 'Streaming', keywords: 'disney hotstar jiocinema' }),
  b('youtube', 'YouTube Premium', siYoutube, { category: 'Streaming' }),
  b('appletv', 'Apple TV+', siAppletv, { tint: '#9aa3b5', category: 'Streaming' }),
  b('sonyliv', 'SonyLIV', '#E4B43B', { domain: 'sonyliv.com', category: 'Streaming' }),
  b('zee5', 'ZEE5', '#8230C6', { domain: 'zee5.com', category: 'Streaming' }),
  b('crunchyroll', 'Crunchyroll', siCrunchyroll, { category: 'Streaming' }),
  b('max', 'HBO Max', siHbomax, { tint: '#6f4cff', category: 'Streaming' }),
  b('paramount', 'Paramount+', siParamountplus, { category: 'Streaming' }),
  b('mubi', 'MUBI', siMubi, { tint: '#8a8f98', category: 'Streaming' }),
  b('twitch', 'Twitch', siTwitch, { category: 'Streaming' }),
  // Music & audio
  b('spotify', 'Spotify', siSpotify, { category: 'Music' }),
  b('applemusic', 'Apple Music', siApplemusic, { category: 'Music' }),
  b('ytmusic', 'YouTube Music', siYoutubemusic, { category: 'Music' }),
  b('tidal', 'Tidal', siTidal, { tint: '#7fd3e6', category: 'Music' }),
  b('deezer', 'Deezer', siDeezer, { category: 'Music' }),
  b('soundcloud', 'SoundCloud', siSoundcloud, { category: 'Music' }),
  b('audible', 'Audible', siAudible, { category: 'Music' }),
  // AI
  b('chatgpt', 'ChatGPT', '#10A37F', { domain: 'chatgpt.com', category: 'AI', keywords: 'openai gpt plus' }),
  b('claude', 'Claude', siClaude, { category: 'AI', keywords: 'anthropic' }),
  b('gemini', 'Google Gemini', siGooglegemini, { category: 'AI', keywords: 'google ai' }),
  b('perplexity', 'Perplexity', siPerplexity, { category: 'AI' }),
  b('cursor', 'Cursor', siCursor, { tint: '#9aa3b5', category: 'AI' }),
  b('elevenlabs', 'ElevenLabs', siElevenlabs, { tint: '#9aa3b5', category: 'AI' }),
  // Cloud & storage
  b('icloud', 'iCloud+', siIcloud, { category: 'Cloud' }),
  b('appleone', 'Apple One', siApple, { tint: '#b8bec9', category: 'Cloud' }),
  b('googleone', 'Google One', siGoogledrive, { category: 'Cloud', keywords: 'drive storage' }),
  b('dropbox', 'Dropbox', siDropbox, { category: 'Cloud' }),
  b('ms365', 'Microsoft 365', '#D83B01', { domain: 'microsoft365.com', category: 'Productivity', keywords: 'office word excel onedrive' }),
  // Productivity
  b('notion', 'Notion', siNotion, { tint: '#b8bec9', category: 'Productivity' }),
  b('todoist', 'Todoist', siTodoist, { category: 'Productivity' }),
  b('raycast', 'Raycast', siRaycast, { category: 'Productivity' }),
  b('setapp', 'Setapp', siSetapp, { category: 'Productivity' }),
  b('evernote', 'Evernote', siEvernote, { category: 'Productivity' }),
  b('grammarly', 'Grammarly', siGrammarly, { category: 'Productivity' }),
  b('1password', '1Password', si1password, { category: 'Productivity' }),
  b('bitwarden', 'Bitwarden', siBitwarden, { category: 'Productivity' }),
  b('zoom', 'Zoom', siZoom, { category: 'Productivity' }),
  b('telegram', 'Telegram Premium', siTelegram, { category: 'Productivity' }),
  b('x', 'X Premium', siX, { tint: '#9aa3b5', category: 'News', keywords: 'twitter' }),
  b('medium', 'Medium', siMedium, { tint: '#9aa3b5', category: 'News' }),
  b('patreon', 'Patreon', siPatreon, { tint: '#ff7a5c', category: 'Other' }),
  b('discord', 'Discord Nitro', siDiscord, { category: 'Gaming' }),
  b('tinder', 'Tinder', siTinder, { category: 'Other' }),
  // Design & dev
  b('figma', 'Figma', siFigma, { category: 'Design' }),
  b('canva', 'Canva', '#00C4CC', { domain: 'canva.com', tint: '#5a8dee', category: 'Design' }),
  b('adobe', 'Adobe Creative Cloud', '#FA0F00', { domain: 'adobe.com', category: 'Design', keywords: 'photoshop lightroom premiere' }),
  b('framer', 'Framer', siFramer, { category: 'Design' }),
  b('webflow', 'Webflow', siWebflow, { category: 'Design' }),
  b('github', 'GitHub', siGithub, { tint: '#9aa3b5', category: 'Dev', keywords: 'copilot' }),
  b('vercel', 'Vercel', siVercel, { tint: '#9aa3b5', category: 'Dev' }),
  b('replit', 'Replit', siReplit, { category: 'Dev' }),
  b('supabase', 'Supabase', siSupabase, { category: 'Dev' }),
  // Gaming
  b('psplus', 'PlayStation Plus', siPlaystation, { category: 'Gaming' }),
  b('gamepass', 'Xbox Game Pass', '#107C10', { domain: 'xbox.com', category: 'Gaming' }),
  b('steam', 'Steam', siSteam, { tint: '#66c0f4', category: 'Gaming' }),
  b('arcade', 'Apple Arcade', siApplearcade, { tint: '#ff5c7a', category: 'Gaming' }),
  // Fitness & life
  b('cultfit', 'cult.fit', '#FF3278', { domain: 'cult.fit', category: 'Fitness', keywords: 'cult gym' }),
  b('strava', 'Strava', siStrava, { category: 'Fitness' }),
  b('headspace', 'Headspace', siHeadspace, { category: 'Fitness' }),
  b('swiggyone', 'Swiggy One', siSwiggy, { category: 'Food' }),
  b('zomatogold', 'Zomato Gold', siZomato, { category: 'Food' }),
  b('uberone', 'Uber One', siUber, { tint: '#9aa3b5', category: 'Food' }),
  // Learning
  b('duolingo', 'Duolingo', siDuolingo, { category: 'Learning' }),
  b('coursera', 'Coursera', siCoursera, { category: 'Learning' }),
  b('udemy', 'Udemy', siUdemy, { category: 'Learning' }),
  // Telecom
  b('airtel', 'Airtel', siAirtel, { category: 'Telecom', keywords: 'postpaid broadband xstream' }),
  b('jio', 'Jio', siJio, { tint: '#2d5bff', category: 'Telecom', keywords: 'jiofiber postpaid' }),
  b('vi', 'Vi', '#EE2737', { domain: 'myvi.in', category: 'Telecom', keywords: 'vodafone idea' }),
  b('tataplay', 'Tata Play', '#E10070', { domain: 'tataplay.com', category: 'Telecom', keywords: 'dth' }),
  b('nordvpn', 'NordVPN', siNordvpn, { category: 'Productivity' }),
  b('expressvpn', 'ExpressVPN', siExpressvpn, { category: 'Productivity' }),
  b('proton', 'Proton', siProton, { category: 'Productivity', keywords: 'mail vpn' }),

  // Lenders
  b('hdfc', 'HDFC Bank', siHdfcbank, { tint: '#2f7bd6', kind: 'emi' }),
  b('icici', 'ICICI Bank', siIcicibank, { tint: '#e0523a', kind: 'emi' }),
  b('axis', 'Axis Bank', siAxisbank, { tint: '#c8346f', kind: 'emi' }),
  b('sbi', 'SBI', '#22409A', { ...SBI, domain: 'sbi.co.in', tint: '#3d6bff', kind: 'emi', keywords: 'state bank of india' }),
  b('kotak', 'Kotak', '#ED1C24', { ...KOTAK, domain: 'kotak.com', kind: 'emi', keywords: 'kotak mahindra' }),
  b('bajaj', 'Bajaj Finserv', '#0072BC', { ...BAJAJ, domain: 'bajajfinserv.in', kind: 'emi', keywords: 'bajaj finance' }),
  b('idfc', 'IDFC FIRST', '#9C1D26', { ...IDFC, domain: 'idfcfirstbank.com', tint: '#d0414c', kind: 'emi' }),
  b('tatacap', 'Tata Capital', '#1C4EA0', { ...TATA, domain: 'tatacapital.com', tint: '#3a77e0', kind: 'emi' }),
  b('hdbfs', 'HDB Financial', '#E41E26', { path: siHdfcbank.path, domain: 'hdbfs.com', kind: 'emi', keywords: 'hdb financial services' }),
  b('applefin', 'Apple', siApple, { tint: '#b8bec9', kind: 'emi', keywords: 'iphone macbook no cost' }),
];

export const brandByKey = new Map(BRANDS.map((x) => [x.key, x]));

export function searchBrands(q: string, kind: Kind): Brand[] {
  const pool = BRANDS.filter((x) => x.kind === kind);
  const s = q.trim().toLowerCase();
  if (!s) return pool;
  return pool
    .map((x) => {
      const n = x.name.toLowerCase();
      const score = n.startsWith(s) ? 0 : n.includes(s) ? 1 : (x.keywords ?? '').includes(s) ? 2 : 9;
      return { x, score };
    })
    .filter((r) => r.score < 9)
    .sort((a, b) => a.score - b.score)
    .map((r) => r.x);
}

// A small set of colours for custom entries. Each one reads well as a gradient on near-black.
export const SWATCHES = ['#ff5a4e', '#ff8a3d', '#f5c542', '#4fd17a', '#2fc4b2', '#3fa3ff', '#5b7cff', '#b06bff', '#ff5fa8', '#b8bec9'];

export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, bl] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

/** Colour for gradients and glows: lifts near-black brand colours so they still show on a dark surface. */
export function tintOf(hex: string, tint?: string): string {
  if (tint) return tint;
  return luminance(hex) < 0.02 ? '#9aa3b5' : hex;
}
