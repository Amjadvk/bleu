// End-date reminders through Web Push.
//
// On iPhone this works only in the home-screen app (iOS 16.4+): Safari tabs
// have no PushManager. The Worker gets each subscription's id, name and end
// date, nothing else.

import { useSyncExternalStore } from 'react';
import { today } from './date';
import type { Item } from './model';
import { getState, subscribe as onStore } from './store';

export type PushStatus = 'unsupported' | 'install' | 'off' | 'on' | 'blocked' | 'busy';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

let status: PushStatus = 'off';
const listeners = new Set<() => void>();
const set = (s: PushStatus) => {
  status = s;
  listeners.forEach((l) => l());
};

export function usePushStatus(): PushStatus {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => status,
    () => status,
  );
}

let registration: Promise<ServiceWorkerRegistration | null> = Promise.resolve(null);

/** Registers the service worker and works out the current state. Call once at startup. */
export function initPush() {
  if (!supported()) {
    set(isIOS() && !standalone() ? 'install' : 'unsupported');
    return;
  }
  registration = navigator.serviceWorker.register('/sw.js').catch(() => null);
  registration.then(async (reg) => {
    if (!reg) return set('unsupported');
    if (Notification.permission === 'denied') return set('blocked');
    const sub = await reg.pushManager.getSubscription();
    set(sub && Notification.permission === 'granted' ? 'on' : 'off');
    if (sub) sync(sub);
  });
  // Keep the server's list in step with the app.
  let t: ReturnType<typeof setTimeout> | undefined;
  onStore(() => {
    if (status !== 'on') return;
    clearTimeout(t);
    t = setTimeout(() => current().then((s) => s && sync(s)), 1200);
  });
}

async function current(): Promise<PushSubscription | null> {
  const reg = await registration;
  return reg ? reg.pushManager.getSubscription() : null;
}

export function remindersFrom(items: Item[]) {
  const now = today();
  return items
    .filter((i) => i.kind === 'sub' && !i.paused && i.endsOn && i.endsOn >= now)
    .map((i) => ({ id: i.id, name: i.name, endsOn: i.endsOn! }));
}

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}

async function sync(sub: PushSubscription) {
  try {
    await post('/api/push/sync', {
      endpoint: sub.endpoint,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      reminders: remindersFrom(getState().items),
    });
  } catch {
    /* offline: the next change or launch syncs again */
  }
}

/** Must run from a tap: asks for permission, subscribes and sends the reminder list. */
export async function enablePush(): Promise<{ ok: boolean; text: string }> {
  if (!supported()) return { ok: false, text: isIOS() ? 'Add Bleu to your Home Screen first' : 'This browser can’t show reminders' };
  set('busy');
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      set(permission === 'denied' ? 'blocked' : 'off');
      return { ok: false, text: permission === 'denied' ? 'Notifications are blocked for Bleu' : 'Reminders stay off' };
    }
    const reg = await registration;
    if (!reg) throw new Error('no service worker');
    await navigator.serviceWorker.ready;
    const { key } = (await fetch('/api/push/key').then((r) => r.json())) as { key: string };
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(key) }));
    await post('/api/push/sync', {
      endpoint: sub.endpoint,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      reminders: remindersFrom(getState().items),
    });
    set('on');
    return { ok: true, text: 'Reminders on' };
  } catch (e) {
    console.error(e);
    set('off');
    return { ok: false, text: 'Couldn’t turn reminders on' };
  }
}

export async function disablePush(): Promise<void> {
  set('busy');
  const sub = await current().catch(() => null);
  if (sub) {
    await post('/api/push/remove', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  set('off');
}

export async function testPush(): Promise<boolean> {
  const sub = await current();
  if (!sub) return false;
  try {
    const r = (await post('/api/push/test', { endpoint: sub.endpoint })) as { ok: boolean };
    return r.ok;
  } catch {
    return false;
  }
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
