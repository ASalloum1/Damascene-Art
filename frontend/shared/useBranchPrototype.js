import { useState } from 'react';

export function useBranchPrototype() {
  const [variant, setVariant] = useState(() => new URL(location.href).searchParams.get('variant') === 'B' ? 'B' : 'A');
  function toggle() {
    const next = variant === 'A' ? 'B' : 'A';
    const url = new URL(location.href);
    url.searchParams.set('variant', next);
    history.replaceState(history.state, '', url);
    setVariant(next);
  }
  return [variant, toggle];
}
