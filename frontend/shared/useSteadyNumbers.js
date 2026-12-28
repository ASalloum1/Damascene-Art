import { useEffect } from 'react';

/** Scrolling the page never changes a typed amount: a number field under the pointer lets go of the wheel. */
export default function useSteadyNumbers() {
  useEffect(() => {
    // The browser steps only a focused number field, and only after this listener.
    const letGo = ({ target }) => { if (target.type === 'number' && target === document.activeElement) target.blur(); };
    document.addEventListener('wheel', letGo, { capture: true, passive: true });
    return () => document.removeEventListener('wheel', letGo, { capture: true });
  }, []);
}
