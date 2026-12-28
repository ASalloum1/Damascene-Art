import { createContext, use } from 'react';

export type Toast = {
  text: string; kind?: 'done' | 'info' | 'error';
  /** Milliseconds, 5000 unless it says otherwise. 0 keeps it until it is closed. */
  lasts?: number;
};
/** `say` shows a short message above every page and gives the way to take it away. A toast only informs: it never holds a button or a link. */
export const ToastContext = createContext<{ say: (toast: Toast) => () => void } | null>(null);

export function useToast() {
  const value = use(ToastContext);
  if (!value) throw new Error('useToast needs ToastProvider');
  return value.say;
}
