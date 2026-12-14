import { useSyncExternalStore } from 'react';

const preview = import.meta.env.DEV || import.meta.env.MODE === 'preview';
const variants = ['a', 'b', 'c', 'd'];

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
