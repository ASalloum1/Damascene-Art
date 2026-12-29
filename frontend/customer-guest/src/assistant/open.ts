import { useSyncExternalStore } from 'react';

// Whether the assistant is open. A page can open it (the contact page does), and the store's rating card hides behind it.
let open = false;
/** The id of the control that opens the assistant. The focus goes back to it when nothing else is left to go to. */
export const OPENER = 'assistant-button';
/** The name of the product somebody asks about, when they came from its page. */
let product: string | null = null;
/** Whether somebody has opened the assistant in this browser before. */
const MET = 'damascene.chatbot.seenFab';
let met = (() => { try { return Boolean(localStorage.getItem(MET)); } catch { return true; } })();
const listeners = new Set<() => void>();
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function openAssistant(next = true, about: string | null = null) {
  if (open === next && product === about) return;
  open = next;
  product = about;
  if (next && !met) {
    met = true;
    try { localStorage.setItem(MET, '1'); } catch { /* it greets again next time */ }
  }
  listeners.forEach((listener) => listener());
}
export const closeAssistant = () => openAssistant(false);
export const useAssistantOpen = () => useSyncExternalStore(listen, () => open);
export const useAskedProduct = () => useSyncExternalStore(listen, () => product);
export const useAssistantMet = () => useSyncExternalStore(listen, () => met);
