import { useSyncExternalStore } from 'react';
import { recall, remember, THEME } from './preferences';

const root = document.documentElement;
const listeners = new Set<() => void>();
const read = () => root.dataset.theme === 'dark';
function show(theme: 'light' | 'dark') {
  root.dataset.theme = theme;
  listeners.forEach((tell) => tell());
}

// Until the visitor chooses, the page follows the device, also while it is open.
let chosen = ['light', 'dark'].includes(recall(THEME) ?? '');
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ({ matches }) => { if (!chosen) show(matches ? 'dark' : 'light'); });

export function swapTheme() {
  const next = read() ? 'light' : 'dark';
  chosen = true;
  remember(THEME, next);
  show(next);
  document.querySelectorAll('meta[name=theme-color]').forEach((meta) => { meta.removeAttribute('media'); meta.setAttribute('content', getComputedStyle(document.body).backgroundColor); });
}

export const useDark = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, read);
