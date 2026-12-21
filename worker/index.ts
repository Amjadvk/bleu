// Bleu's backend: end-date reminders over Web Push, encrypted backups, and a
// public read-only widget feed with its logos.
//
// Backups arrive already encrypted on the phone. When reminders are on, the app sends this
// Worker only what it needs: each subscription's id, name and end date, plus
// the device's time zone. An hourly cron sends the reminders at 9:00 local
// time, 3 days before, the day before and on the last day.

import { cleanSpec, renderLogo, slugFor, type LogoSpec } from './logo';
import { isPushEndpoint, sendPush, type PushKeys } from './push';

interface Reminder {
  id: string;
  name: string;
  endsOn: string;
}
interface Message {
  title: string;
  body: string;
  tag: string;
}
interface Row {
  endpoint: string;
  tz: string;
  reminders: string;
  inbox: string;
  sent: string;
}

const HOUR = 9;
const STAGES = [3, 1, 0];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      return await api(req, url.pathname, env, ctx);
    } catch (e) {
      console.error(e);
      return json({ error: 'Something went wrong' }, 500);
    }
  },

  async scheduled(_event, env, ctx): Promise<void> {
    ctx.waitUntil(runReminders(env));
  },
} satisfies ExportedHandler<Env>;

async function api(req: Request, path: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (path === '/api/widget' || path === '/api/widget/owner') return widget(req, path, env, ctx);
  if (path.startsWith('/api/logo/')) return logo(req, path.slice('/api/logo/'.length), env);
  if (path.startsWith('/api/backup/')) return backup(req, path.slice('/api/backup/'.length), env);
  if (path === '/api/push/key' && req.method === 'GET') return json({ key: env.VAPID_PUBLIC });
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || !isPushEndpoint(body.endpoint)) return json({ error: 'Bad endpoint' }, 400);
  const endpoint = body.endpoint;

  switch (path) {
    case '/api/push/sync': {
      const reminders = cleanReminders(body.reminders);
      const tz = validTz(body.tz) ? (body.tz as string) : 'UTC';
      await env.DB.prepare(
        `INSERT INTO push_subs (endpoint, tz, reminders, updated_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(endpoint) DO UPDATE SET tz = ?2, reminders = ?3, updated_at = ?4`,
      )
        .bind(endpoint, tz, JSON.stringify(reminders), Date.now())
        .run();
      return json({ ok: true, count: reminders.length });
    }
    case '/api/push/remove': {
      await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?1').bind(endpoint).run();
      return json({ ok: true });
    }
    case '/api/push/inbox': {
      // Read and clear in one transaction so two wake-ups never show the same message twice.
      const [read] = await env.DB.batch<{ inbox: string }>([
        env.DB.prepare('SELECT inbox FROM push_subs WHERE endpoint = ?1').bind(endpoint),
        env.DB.prepare(`UPDATE push_subs SET inbox = '[]' WHERE endpoint = ?1`).bind(endpoint),
      ]);
      const row = read.results[0];
      return json(row ? (JSON.parse(row.inbox) as Message[]) : []);
    }
    case '/api/push/test': {
      const row = await env.DB.prepare('SELECT endpoint FROM push_subs WHERE endpoint = ?1').bind(endpoint).first();
      if (!row) return json({ error: 'Turn reminders on first' }, 404);
      await queue(env, endpoint, [{ title: 'Bleu', body: 'Reminders are on', tag: 'bleu-test' }]);
      const status = await sendPush(endpoint, keys(env));
      if (status === 404 || status === 410) await drop(env, endpoint);
      return json({ ok: status >= 200 && status < 300, status });
    }
  }
  return json({ error: 'Not found' }, 404);
}

// Encrypted backups. The app encrypts before sending, so this only stores and
// returns an opaque blob under a hash of the recovery code.
const BACKUP_ID = /^[0-9a-f]{64}$/;
const BLOB = /^[A-Za-z0-9+/]+=*$/;
const MAX_BLOB = 1_000_000;

async function backup(req: Request, id: string, env: Env): Promise<Response> {
  if (!BACKUP_ID.test(id)) return json({ error: 'Not found' }, 404);
  if (req.method === 'GET') {
    const row = await env.DB.prepare('SELECT data, updated_at FROM backups WHERE id = ?1').bind(id).first<{ data: string; updated_at: number }>();
    return row ? json({ data: row.data, updatedAt: row.updated_at }) : json({ error: 'No backup for this code' }, 404);
  }
  if (req.method === 'PUT') {
    const body = (await req.json().catch(() => null)) as { data?: unknown } | null;
    const data = body?.data;
    if (typeof data !== 'string' || data.length > MAX_BLOB || !BLOB.test(data)) return json({ error: 'Bad backup' }, 400);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO backups (id, data, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(id) DO UPDATE SET data = ?2, updated_at = ?3`,
    )
      .bind(id, data, now)
      .run();
    return json({ ok: true, updatedAt: now });
  }
  if (req.method === 'DELETE') {
    // Used when the person switches to a new code. The id can only be derived from the code.
    await env.DB.prepare('DELETE FROM backups WHERE id = ?1').bind(id).run();
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
}

// ---------------------------------------------------------------- Widget feed
//
// GET /api/widget is public: no key, no id, CORS open, so any widget app can read
// it. It lists the active subscriptions and EMIs the app last published, in plain
// JSON. Writing needs the owner key, which the app derives from its recovery code.
// The first app to publish claims the feed; after that, other keys are refused.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};
const KEY = /^[0-9a-f]{64}$/;
const MAX_FEED = 800_000;

interface FeedItem {
  name: string;
  amount: number;
  currency: string;
  type: 'subscription' | 'emi';
  cycle: string;
  nextDate: string;
  endDate?: string;
  /** https URL of a 128 px PNG on this host; absent when the item has no logo */
  logo?: string;
}

async function widget(req: Request, path: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (path === '/api/widget' && req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (path === '/api/widget' && req.method === 'GET') {
    const row = await env.DB.prepare('SELECT data, updated_at FROM widget_feed WHERE id = 1').first<{ data: string; updated_at: number }>();
    const headers: Record<string, string> = { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' };
    if (row) headers['last-modified'] = new Date(row.updated_at).toUTCString();
    let data = row?.data ?? '[]';
    // Leave out logos the Worker found the source has none for (the app shows a monogram there).
    const { results: gone } = await env.DB.prepare('SELECT slug FROM logos WHERE missing = 1').all<{ slug: string }>();
    if (gone.length) {
      const drop = new Set(gone.map((g) => g.slug));
      const items = JSON.parse(data) as FeedItem[];
      for (const i of items) if (i.logo && drop.has(i.logo.slice(i.logo.lastIndexOf('/') + 1, -4))) delete i.logo;
      data = JSON.stringify(items);
    }
    return new Response(data, { headers });
  }

  // Writes: same-origin only (no CORS headers), and only with the owner key.
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!KEY.test(token)) return json({ error: 'Missing key' }, 401);
  const hash = await sha256hex(token);
  const row = await env.DB.prepare('SELECT owner FROM widget_feed WHERE id = 1').first<{ owner: string }>();

  if (path === '/api/widget' && req.method === 'PUT') {
    if (row && row.owner !== hash) return json({ error: 'Another app owns this feed' }, 403);
    const text = await req.text();
    if (text.length > MAX_FEED) return json({ error: 'Too large' }, 413);
    let body: { items?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'Bad feed' }, 400);
    }
    const cleaned = cleanFeed(body.items);
    if (!cleaned) return json({ error: 'Bad feed' }, 400);
    const now = Date.now();
    // Owner check first, so only the owner's recipes are registered.
    if (!row) {
      const claim = await env.DB.prepare('INSERT OR IGNORE INTO widget_feed (id, owner, data, updated_at) VALUES (1, ?1, ?2, ?3)').bind(hash, '[]', now).run();
      if (!claim.meta.changes) return json({ error: 'Another app owns this feed' }, 403);
    }
    const origin = new URL(req.url).origin;
    const logos = new Map<string, string>();
    const items: FeedItem[] = await Promise.all(
      cleaned.map(async ({ spec, ...item }) => {
        if (!spec) return item;
        const slug = await slugFor(item.name, spec);
        logos.set(slug, JSON.stringify(spec));
        return { ...item, logo: `${origin}/api/logo/${slug}.png` };
      }),
    );
    // New logos are drawn on first request; ones no item uses any more are dropped.
    await env.DB.batch([
      ...[...logos].map(([slug, spec]) =>
        env.DB.prepare('INSERT INTO logos (slug, spec, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(slug) DO NOTHING').bind(slug, spec, now),
      ),
      env.DB.prepare('DELETE FROM logos WHERE slug NOT IN (SELECT value FROM json_each(?1))').bind(JSON.stringify([...logos.keys()])),
    ]);
    // Website icons may turn out to be Google's generic globe, which the feed should
    // leave out, so new ones are checked (and drawn) now rather than on first view.
    ctx.waitUntil(checkNewSiteLogos(env));
    // Claiming and updating in one statement; the WHERE keeps a racing claim from taking over.
    const res = await env.DB.prepare(
      `INSERT INTO widget_feed (id, owner, data, updated_at) VALUES (1, ?1, ?2, ?3)
       ON CONFLICT(id) DO UPDATE SET data = ?2, updated_at = ?3 WHERE owner = ?1`,
    )
      .bind(hash, JSON.stringify(items), now)
      .run();
    if (!res.meta.changes) return json({ error: 'Another app owns this feed' }, 403);
    return json({ ok: true, count: items.length, updatedAt: now });
  }

  // Hands the feed to a new key when the person changes their recovery code.
  if (path === '/api/widget/owner' && req.method === 'POST') {
    const body = (await req.json().catch(() => null)) as { owner?: unknown } | null;
    const next = body?.owner;
    if (typeof next !== 'string' || !KEY.test(next)) return json({ error: 'Bad owner' }, 400);
    if (!row) return json({ error: 'No feed yet' }, 404);
    if (row.owner !== hash) return json({ error: 'Another app owns this feed' }, 403);
    await env.DB.prepare('UPDATE widget_feed SET owner = ?2 WHERE id = 1 AND owner = ?1').bind(hash, next).run();
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
}

/**
 * Keeps only the documented fields. An item with a wrong field is skipped, not
 * the whole feed. Null when the list itself is wrong.
 */
function cleanFeed(v: unknown): (FeedItem & { spec: LogoSpec | null })[] | null {
  if (!Array.isArray(v) || v.length > 300) return null;
  const out: (FeedItem & { spec: LogoSpec | null })[] = [];
  for (const x of v as Record<string, unknown>[]) {
    if (!x || typeof x !== 'object') continue;
    const { name, amount, currency, type, cycle, nextDate, endDate, logo } = x;
    if (typeof name !== 'string' || !name.trim()) continue;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > 1e12) continue;
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) continue;
    if (type !== 'subscription' && type !== 'emi') continue;
    if (typeof cycle !== 'string' || !/^[a-z0-9 -]{1,24}$/.test(cycle)) continue;
    if (typeof nextDate !== 'string' || !ISO.test(nextDate)) continue;
    const item: FeedItem = { name: name.trim().slice(0, 80), amount: Math.round(amount * 100) / 100, currency, type, cycle, nextDate };
    if (type === 'emi' && typeof endDate === 'string' && ISO.test(endDate)) item.endDate = endDate;
    out.push({ ...item, spec: cleanSpec(logo) });
  }
  return out;
}

// GET /api/logo/<slug>.png: a logo registered by the feed, drawn once and kept in D1.
const LOGO_SLUG = /^([a-z0-9-]{1,48})\.png$/;
const RETRY_MISSING = 86_400_000;

async function logo(req: Request, file: string, env: Env): Promise<Response> {
  const slug = LOGO_SLUG.exec(file)?.[1];
  if (!slug || (req.method !== 'GET' && req.method !== 'HEAD')) return json({ error: 'Not found' }, 404);
  const row = await env.DB.prepare('SELECT spec, png, missing, updated_at FROM logos WHERE slug = ?1')
    .bind(slug)
    .first<{ spec: string; png: ArrayBuffer | number[] | null; missing: number; updated_at: number }>();
  if (!row) return noLogo();
  if (row.png) return png(new Uint8Array(row.png as ArrayBuffer));
  if (row.missing && Date.now() - row.updated_at < RETRY_MISSING) return noLogo();

  const bytes = await drawLogo(env, slug, row.spec);
  if (bytes === undefined)
    return new Response('Logo unavailable', { status: 503, headers: { ...CORS, 'retry-after': '60', 'cache-control': 'no-store' } });
  return bytes ? png(bytes) : noLogo();
}

/** Draws and stores a logo. Null: the source has none. Undefined: unreachable just now, tried again later. */
async function drawLogo(env: Env, slug: string, specJson: string): Promise<Uint8Array | null | undefined> {
  const spec = cleanSpec(JSON.parse(specJson));
  let bytes: Uint8Array | null;
  try {
    bytes = spec && (await renderLogo(spec));
  } catch (e) {
    console.error('logo', slug, e);
    return undefined;
  }
  await env.DB.prepare('UPDATE logos SET png = ?2, missing = ?3, updated_at = ?4 WHERE slug = ?1')
    .bind(slug, bytes, bytes ? 0 : 1, Date.now())
    .run();
  return bytes;
}

async function checkNewSiteLogos(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT slug, spec FROM logos WHERE png IS NULL AND missing = 0 AND json_extract(spec, '$.domain') IS NOT NULL LIMIT 5`,
  ).all<{ slug: string; spec: string }>();
  for (const r of results) await drawLogo(env, r.slug, r.spec);
}

const png = (bytes: Uint8Array) =>
  new Response(bytes, {
    headers: { ...CORS, 'content-type': 'image/png', 'content-length': String(bytes.length), 'cache-control': 'public, max-age=604800' },
  });
const noLogo = () => new Response('No logo', { status: 404, headers: { ...CORS, 'cache-control': 'public, max-age=300' } });

async function sha256hex(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function runReminders(env: Env) {
  const { results } = await env.DB.prepare('SELECT endpoint, tz, reminders, inbox, sent FROM push_subs').all<Row>();
  for (const row of results) {
    const { date, hour } = localNow(row.tz);
    if (hour < HOUR) continue;
    const reminders = JSON.parse(row.reminders) as Reminder[];
    const sent = new Set(JSON.parse(row.sent) as string[]);
    const fresh: Message[] = [];
    for (const r of reminders) {
      for (const d of STAGES) {
        const key = `${r.id}:${r.endsOn}:${d}`;
        if (sent.has(key) || addDays(r.endsOn, -d) !== date) continue;
        sent.add(key);
        fresh.push({ title: r.name, body: d === 0 ? 'Last day today' : d === 1 ? 'Ends tomorrow' : `Ends in ${d} days`, tag: `bleu-${r.id}` });
      }
    }
    if (!fresh.length) continue;
    // Forget keys for end dates long gone.
    const cutoff = addDays(date, -30);
    const keep = [...sent].filter((k) => (k.split(':')[1] ?? '') >= cutoff);
    await env.DB.prepare('UPDATE push_subs SET sent = ?2 WHERE endpoint = ?1').bind(row.endpoint, JSON.stringify(keep)).run();
    await queue(env, row.endpoint, fresh);
    try {
      const status = await sendPush(row.endpoint, keys(env));
      if (status === 404 || status === 410) await drop(env, row.endpoint);
      else if (status >= 300) console.warn('push failed', status);
    } catch (e) {
      console.error('push error', e);
    }
  }
}

async function queue(env: Env, endpoint: string, msgs: Message[]) {
  const row = await env.DB.prepare('SELECT inbox FROM push_subs WHERE endpoint = ?1').bind(endpoint).first<{ inbox: string }>();
  const inbox = [...(JSON.parse(row?.inbox ?? '[]') as Message[]), ...msgs].slice(-20);
  await env.DB.prepare('UPDATE push_subs SET inbox = ?2 WHERE endpoint = ?1').bind(endpoint, JSON.stringify(inbox)).run();
}

const drop = (env: Env, endpoint: string) => env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?1').bind(endpoint).run();

const keys = (env: Env): PushKeys => ({ publicKey: env.VAPID_PUBLIC, privateJwk: env.VAPID_PRIVATE_JWK, subject: env.VAPID_SUBJECT });

function cleanReminders(v: unknown): Reminder[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Reminder => !!r && typeof r.id === 'string' && typeof r.name === 'string' && typeof r.endsOn === 'string' && ISO.test(r.endsOn))
    .slice(0, 200)
    .map((r) => ({ id: r.id.slice(0, 64), name: r.name.slice(0, 80), endsOn: r.endsOn }));
}

function validTz(tz: unknown): boolean {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Today's date (YYYY-MM-DD) and hour in a time zone. */
export function localNow(tz: string, at = new Date()): { date: string; hour: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
