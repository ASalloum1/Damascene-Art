import { useSyncExternalStore } from 'react';
import { remember } from './lang';

const root = document.documentElement;
const listeners = new Set<() => void>();
const read = () => root.dataset.theme === 'dark';

export function swapTheme() {
  const next = read() ? 'light' : 'dark';
  root.dataset.theme = next;
  remember('z2-theme', next);
  listeners.forEach((tell) => tell());
}

export const useDark = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, read);
