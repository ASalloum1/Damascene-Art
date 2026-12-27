import { useSyncExternalStore } from 'react';

// Whether the assistant is open. A page can open it (the contact page does), and the store's rating card hides behind it.
let open = false;
/** The name of the product somebody asks about, when they came from its page. */
let product: string | null = null;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function openAssistant(next = true, about: string | null = null) {
  if (open === next && product === about) return;
  open = next;
  product = about;
  listeners.forEach((listener) => listener());
}
export const closeAssistant = () => openAssistant(false);
export const useAssistantOpen = () => useSyncExternalStore(listen, () => open);
export const useAskedProduct = () => useSyncExternalStore(listen, () => product);
