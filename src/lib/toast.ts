import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  text: string;
  tone?: 'ok' | 'warn';
  action?: { label: string; run: () => void };
}

let current: Toast | null = null;
let timer: number | undefined;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export function toast(t: Omit<Toast, 'id'>, ms = 4200) {
  current = { ...t, id: Date.now() };
  clearTimeout(timer);
  timer = window.setTimeout(dismiss, ms);
  emit();
}

export function dismiss() {
  current = null;
  emit();
}

export function useToast() {
  return useSyncExternalStore(
    (l) => (ls.add(l), () => ls.delete(l)),
    () => current,
  );
}
