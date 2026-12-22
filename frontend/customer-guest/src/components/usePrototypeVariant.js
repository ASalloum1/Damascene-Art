// PROTOTYPE (#375): the layout chosen by `?variant=` or the switcher. Removed after the owner picks.
import { useCallback, useState } from 'react';

const VARIANTS = ['A', 'B', 'C'];

export function usePrototypeVariant(key) {
  const [variant, setVariant] = useState(() => {
    const asked = [new URLSearchParams(window.location.search).get('variant'), window.sessionStorage.getItem(key)]
      .find((value) => VARIANTS.includes(value)) ?? 'A';
    window.sessionStorage.setItem(key, asked);
    return asked;
  });
  const change = useCallback((next) => {
    window.sessionStorage.setItem(key, next);
    const url = new URL(window.location.href);
    url.searchParams.set('variant', next);
    window.history.replaceState(window.history.state, '', url);
    setVariant(next);
  }, [key]);
  return [variant, change];
}
