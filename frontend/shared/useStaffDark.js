import { useSyncExternalStore } from 'react';

const scheme = window.matchMedia('(prefers-color-scheme: dark)');

function watchScheme(callback) {
  scheme.addEventListener('change', callback);
  return () => scheme.removeEventListener('change', callback);
}

export function useStaffDark(theme) {
  const systemDark = useSyncExternalStore(watchScheme, () => scheme.matches);
  return theme === 'dark' || (theme === 'system' && systemDark);
}
