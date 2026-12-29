import { useEffect, useSyncExternalStore } from 'react';

/** The page with everything the shop has for these words. The page itself writes its address in the same way. */
export const searchPage = (words: string) => (words ? `/search?${new URLSearchParams({ q: words })}` : '/search');

// Whether the search window is open. The button of the header opens it, and Ctrl+K or Cmd+K on every page.
let open = false;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function openFind(next = true) {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
}
export const closeFind = () => openFind(false);
export const useFindOpen = () => useSyncExternalStore(listen, () => open);

/** The key K, also where the keyboard writes Arabic. */
const isK = ({ key, code }: KeyboardEvent) => key.toLowerCase() === 'k' || (code === 'KeyK' && !/^[a-z]$/i.test(key));
/** Ctrl+K and Cmd+K open the window, but not over another dialog. While it is open they change nothing in it, and the browser does nothing with them either. */
export function useFindKey() {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!isK(event) || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.defaultPrevented) return;
      if (!open && document.querySelector('dialog[open], [role="dialog"]')) return;
      event.preventDefault();
      openFind();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);
}
