import { createContext, useContext } from 'react';

// Kept apart from Toast.jsx so that file exports only components, which
// React Fast Refresh needs to hot-reload it without a full page reload.
export const ToastContext = createContext(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
