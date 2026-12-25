import { useSyncExternalStore } from 'react';

// Whether the assistant is open. A page can open it (the contact page does), and the store's rating card hides behind it.
let open = false;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function openAssistant(next = true) {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
}
export const closeAssistant = () => openAssistant(false);
export const useAssistantOpen = () => useSyncExternalStore(listen, () => open);
