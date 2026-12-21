// Automatic encrypted backup to the Worker.
//
// Each install starts with a random code, which the person can change to their
// own (at least 8 characters). The data is encrypted on the phone with a key
// derived from the code, and stored under a separate value derived from it, so
// the server holds only ciphertext and never sees the code. Entering the code
// on a new install (or after removing the home-screen app) brings it all back.
// Derivation uses PBKDF2 so a short personal code is slow to guess.

import { useSyncExternalStore } from 'react';
import { cycleLabel, today } from './date';
import { logoSpec } from './logoSpec';
import type { State } from './model';
import { isActive, isEmi, loanStats, nextDue } from './schedule';
import { actions, getState, subscribe as onStore } from './store';

const META = 'bleu:backup';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const CODE_LEN = 20;
export const MIN_CODE = 8;
const SCHEME = 2;

interface Meta {
  v?: number;
  /** As the person typed it (or the generated one), for display */
  code: string;
  /** Chosen by the person rather than generated */
  custom?: boolean;
  /** There are changes not yet on the server */
  dirty: boolean;
  savedAt?: number;
  /** The person has copied the code at least once */
  copied?: boolean;
  /** Last time the public widget feed was published, and the day (dates in it roll over daily) */
  widgetAt?: number;
  widgetDay?: string;
}

export type BackupStatus = 'saving' | 'saved' | 'offline' | 'error';
/** off: this install doesn't publish (code never saved or chosen); taken: another code owns the feed */
export type WidgetStatus = 'off' | 'live' | 'taken' | 'error';

let meta: Meta | null = null;
let status: BackupStatus = 'saved';
let widgetStatus: WidgetStatus = 'off';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function loadMeta(): Meta | null {
  try {
    const m = JSON.parse(localStorage.getItem(META) ?? 'null') as Meta | null;
    if (!m || typeof m.code !== 'string' || !parseCode(m.code)) return null;
    // Saved under an older scheme: save again under the current one.
    return m.v === SCHEME ? m : { ...m, v: SCHEME, dirty: true };
  } catch {
    return null;
  }
}

function saveMeta() {
  try {
    localStorage.setItem(META, JSON.stringify(meta));
  } catch {
    /* blocked storage: the backup still runs this session */
  }
  emit();
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

/** Generated codes as "ABCD-EFGH-…"; a person's own code as typed */
export const formatCode = (code: string, custom?: boolean) => (custom ? code : code.match(/.{1,4}/g)!.join('-'));

/**
 * The form a code is matched in: case, spaces and dashes don't matter, so
 * "My Bills-2026" and "mybills2026" are the same code. Null when too short.
 */
export function parseCode(input: string): string | null {
  const c = input.normalize('NFKC').toLowerCase().replace(/[\s\-_]/g, '');
  return c.length >= MIN_CODE ? c : null;
}

// ---- crypto

const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const derived = new Map<string, Promise<{ id: string; key: CryptoKey; widget: string }>>();

/**
 * Storage id, encryption key and widget-feed write key for a code (slow on
 * purpose, so cached). PBKDF2 makes its output in 32-byte blocks that don't
 * depend on how many are asked for, so the id and key are the same as before
 * the third block (the widget key) was added.
 */
function derive(input: string) {
  const code = parseCode(input);
  if (!code) return Promise.reject(new Error('Code too short'));
  let p = derived.get(code);
  if (!p) {
    p = (async () => {
      const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
      const bits = new Uint8Array(
        await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('bleu-backup-v2'), iterations: 300_000 }, base, 768),
      );
      const id = hex(bits.slice(0, 32));
      const key = await crypto.subtle.importKey('raw', bits.slice(32, 64), 'AES-GCM', false, ['encrypt', 'decrypt']);
      const widget = hex(bits.slice(64, 96));
      return { id, key, widget };
    })();
    p.catch(() => derived.delete(code));
    derived.set(code, p);
  }
  return p;
}

async function seal(state: State, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(state))));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

async function open(blob: string, key: CryptoKey): Promise<State> {
  const raw = unb64(blob);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  return JSON.parse(new TextDecoder().decode(pt)) as State;
}

// ---- saving

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;

function schedule(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), ms);
}

/** Uploads the current data if anything changed since the last save. */
export async function flush(): Promise<void> {
  if (running) return running.then(() => flush());
  if (!meta?.dirty) return;
  const code = meta.code;
  const snapshot = getState();
  meta.dirty = false;
  status = 'saving';
  saveMeta();
  running = (async () => {
    try {
      const { id, key } = await derive(code);
      const body = JSON.stringify({ data: await seal(snapshot, key) });
      const res = await fetch(`/api/backup/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body,
        // lets the save finish as the app closes; browsers cap such requests at 64 KB
        keepalive: body.length < 60_000,
      });
      if (!res.ok) throw new Error(`backup ${res.status}`);
      if (meta && meta.code === code) meta.savedAt = Date.now();
      status = 'saved';
      publishWidget();
    } catch {
      // Try again later; the change is kept on the phone meanwhile.
      if (meta && meta.code === code) meta.dirty = true;
      status = navigator.onLine ? 'error' : 'offline';
      schedule(30_000);
    } finally {
      running = null;
      saveMeta();
    }
  })();
  return running;
}

/** Starts the backup. Call once at startup. */
export function initBackup() {
  // Ask the browser not to clear this site's storage under pressure.
  navigator.storage?.persist?.().catch(() => {});

  meta = loadMeta();
  if (!meta) meta = { v: SCHEME, code: newCode(), dirty: true };
  saveMeta();
  onStore(() => {
    if (!meta) return;
    if (!meta.dirty) {
      meta.dirty = true;
      saveMeta();
    }
    schedule(1500);
  });
  window.addEventListener('online', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
    else refreshWidget();
  });
  if (meta.dirty) schedule(500);
  else refreshWidget();
}

// ---- public widget feed
//
// A plain JSON list of the active subscriptions and EMIs, published at
// /api/widget for home-screen widgets. Unlike the backup it is not encrypted,
// and it holds only what a widget shows. It is written with a key derived from
// the recovery code, and only from an install whose code the person chose or
// saved, so a stray install with a throwaway code never takes the feed.

const canPublish = () => !!meta && (!!meta.custom || !!meta.copied);

/** What the widget sees: active items with a charge coming, so paused, ended and paid-off ones drop out. */
export function widgetFeed(state: State) {
  const currency = state.settings.currency;
  return state.items
    .filter(isActive)
    .map((i) => {
      const emi = isEmi(i);
      return {
        name: i.name,
        amount: i.amount,
        currency,
        type: emi ? ('emi' as const) : ('subscription' as const),
        cycle: (emi ? 'monthly' : cycleLabel(i.cycle)).toLowerCase(),
        nextDate: nextDue(i)?.date,
        ...(emi ? { endDate: loanStats(i).lastDate } : {}),
        // The Worker turns this into a logo URL; absent when the app shows a monogram.
        ...((logo) => (logo ? { logo } : {}))(logoSpec(i)),
      };
    })
    // Free trackers and subscriptions past their last charge have nothing coming up.
    .filter((x): x is typeof x & { nextDate: string } => !!x.nextDate && !!x.name.trim())
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

// Publishes go one at a time, and each reads the data when it is sent, so the
// last one to land always carries the latest state.
let widgetChain: Promise<void> = Promise.resolve();
let widgetQueued = false;

function publishWidget() {
  if (widgetQueued) return;
  widgetQueued = true;
  widgetChain = widgetChain.then(async () => {
    widgetQueued = false;
    await sendWidget();
  });
}

async function sendWidget() {
  if (!meta || !canPublish()) return setWidget('off');
  const code = meta.code;
  try {
    const { widget } = await derive(code);
    const res = await fetch('/api/widget', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${widget}` },
      body: JSON.stringify({ items: widgetFeed(getState()) }),
      keepalive: true,
    });
    if (res.status === 403) return setWidget('taken');
    if (!res.ok) throw new Error(`widget ${res.status}`);
    if (meta && meta.code === code) {
      meta.widgetAt = Date.now();
      meta.widgetDay = today();
    }
    setWidget('live');
  } catch {
    setWidget('error');
  }
}

function setWidget(s: WidgetStatus) {
  widgetStatus = s;
  saveMeta();
}

/** Next dates move on with the calendar, so republish once a day even with no edits. */
function refreshWidget() {
  if (!meta || !canPublish()) return setWidget('off');
  if (meta.dirty || running) return; // the coming save publishes it
  if (meta.widgetDay !== today() || widgetStatus === 'off' || widgetStatus === 'error') publishWidget();
}

/** Before switching codes: hand the feed to the new code's key, if the old one owns it. */
async function moveWidget(oldCode: string, newCode: string) {
  try {
    const [{ widget: from }, { widget: to }] = await Promise.all([derive(oldCode), derive(newCode)]);
    const owner = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(to))), (b) => b.toString(16).padStart(2, '0')).join('');
    await fetch('/api/widget/owner', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${from}` },
      body: JSON.stringify({ owner }),
    });
  } catch {
    /* not the owner, or offline: nothing to hand over */
  }
}

// ---- restoring

/**
 * Replaces this install's data with the backup saved under `input`, and makes
 * that code this install's code from now on. Returns an undo.
 */
export async function restoreFromCode(input: string): Promise<{ count: number; undo: () => void }> {
  const code = input.trim();
  if (!parseCode(code)) throw new Error(`Codes are at least ${MIN_CODE} characters.`);
  const { id, key } = await derive(code);
  let res: Response;
  try {
    res = await fetch(`/api/backup/${id}`, { cache: 'no-store' });
  } catch {
    throw new Error('You’re offline. Connect and try again.');
  }
  if (res.status === 404) throw new Error('No backup found for that code.');
  if (!res.ok) throw new Error('Couldn’t reach the backup. Try again.');
  const { data } = (await res.json()) as { data: string };
  let state: State;
  try {
    state = await open(data, key);
  } catch {
    throw new Error('That backup couldn’t be opened with this code.');
  }
  if (!state || !Array.isArray(state.items)) throw new Error('That backup is empty or damaged.');

  // Switch code and data together, so nothing is saved over the backup before it is loaded.
  const before = { state: getState(), meta: meta ? { ...meta } : null };
  meta = { v: SCHEME, code, custom: !isGenerated(code), dirty: false, savedAt: Date.now(), copied: true };
  saveMeta();
  actions.replace(state);
  meta.dirty = false;
  clearTimeout(timer);
  status = 'saved';
  saveMeta();
  publishWidget();

  return {
    count: state.items.length + (Array.isArray(state.debts) ? state.debts.length : 0),
    // Back to the old code first, so the old data goes to its own slot and the restored backup stays as it was.
    undo: () => {
      if (before.meta) {
        meta = { ...before.meta, dirty: true };
        saveMeta();
      }
      actions.replace(before.state);
    },
  };
}

const isGenerated = (code: string) => code.length === CODE_LEN && [...code].every((c) => ALPHABET.includes(c));

/**
 * Switches this install to a code the person chose, saves everything under
 * it, then removes the backup kept under the old code.
 */
export async function setOwnCode(input: string): Promise<void> {
  const code = input.trim();
  const norm = parseCode(code);
  if (!norm) throw new Error(`Use at least ${MIN_CODE} characters.`);
  if (!meta) throw new Error('Backup isn’t running.');
  if (norm === parseCode(meta.code)) {
    meta = { ...meta, code, custom: true, copied: true };
    saveMeta();
    return;
  }
  const { id } = await derive(code);
  let res: Response;
  try {
    res = await fetch(`/api/backup/${id}`, { cache: 'no-store' });
  } catch {
    throw new Error('You’re offline. Connect and try again.');
  }
  // Never save over a backup that already exists under that code.
  if (res.ok) throw new Error('That code already has a backup. To load it, use Restore with a code.');
  if (res.status !== 404) throw new Error('Couldn’t reach the backup. Try again.');

  const old = meta.code;
  await moveWidget(old, code);
  meta = { v: SCHEME, code, custom: true, copied: true, dirty: true };
  saveMeta();
  await flush();
  if (meta.dirty) throw new Error('Code changed, but saving failed. It will keep trying.');
  derive(old)
    .then(({ id: oldId }) => fetch(`/api/backup/${oldId}`, { method: 'DELETE' }))
    .catch(() => {});
}

export function markCopied() {
  if (meta && !meta.copied) {
    meta.copied = true;
    saveMeta();
    refreshWidget();
  }
}

// ---- React

interface Snapshot {
  code: string;
  custom: boolean;
  widget: WidgetStatus;
  widgetAt?: number;
  status: BackupStatus;
  savedAt?: number;
  copied: boolean;
  pending: boolean;
}
let snap: Snapshot | null = null;
let snapKey = '';

export function useBackup(): Snapshot | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => {
      if (!meta) return null;
      const k = `${meta.code}|${meta.custom}|${status}|${meta.savedAt}|${meta.copied}|${meta.dirty}|${widgetStatus}|${meta.widgetAt}`;
      if (k !== snapKey) {
        snapKey = k;
        snap = { code: meta.code, custom: !!meta.custom, widget: widgetStatus, widgetAt: meta.widgetAt, status, savedAt: meta.savedAt, copied: !!meta.copied, pending: meta.dirty };
      }
      return snap;
    },
  );
}
