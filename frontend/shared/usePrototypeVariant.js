// PROTOTYPE (#96): the ?variant= key for PrototypeVariantSwitcher.
import { useCallback, useEffect, useState } from 'react';

const SHOW_SWITCHER = import.meta.env.DEV;

function variantFromUrl(keys) {
  const value = new URLSearchParams(window.location.search).get('variant')?.toUpperCase();
  return keys.includes(value) ? value : keys[0];
}

/** The current variant key, seeded from the URL and kept in it with replaceState. */
export default function usePrototypeVariant(keys) {
  const [variant, setVariantState] = useState(() => (SHOW_SWITCHER ? variantFromUrl(keys) : keys[0]));

  useEffect(() => {
    if (!SHOW_SWITCHER) return undefined;
    const sync = () => setVariantState(variantFromUrl(keys));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [keys]);

  const setVariant = useCallback((next) => {
    const url = new URL(window.location.href);
    url.searchParams.set('variant', next);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    setVariantState(next);
  }, []);

  return [variant, setVariant];
}

