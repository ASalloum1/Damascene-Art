// A button is disabled while its request runs, and a disabled button loses the focus. Somebody at a keyboard
// would start again from the top of the page.
import { useEffect } from 'react';

/** Gives the focus back to `button` when it stops being `busy`, unless something else has it by then. */
export function useKeptFocus(button, busy) {
  useEffect(() => {
    if (!busy) return undefined;
    const pressed = button.current;
    return () => { if (document.activeElement === document.body) pressed?.focus(); };
  }, [button, busy]);
}
