import { useSyncExternalStore } from 'react';

export const preview = import.meta.env.DEV || import.meta.env.MODE === 'preview';
export const variants = ['a', 'b', 'c', 'd'];

export function selectVariant(parameter, key) {
  const url = new URL(window.location.href);
  url.searchParams.set(parameter, key);
  window.history.replaceState(window.history.state, '', url);
  window.dispatchEvent(new Event('picker-variant'));
}

function subscribe(notify) {
  if (!preview) return () => {};
  window.addEventListener('popstate', notify);
  window.addEventListener('picker-variant', notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener('picker-variant', notify);
  };
}

export default function usePickerVariant(parameter) {
  return useSyncExternalStore(subscribe, () => {
    if (!preview) return 'a';
    const key = new URLSearchParams(window.location.search).get(parameter);
    return variants.includes(key) ? key : 'a';
  });
}
