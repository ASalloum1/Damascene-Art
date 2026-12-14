// Prototype entry gate (#276, branch prototype/276-staff-login).
// Returns 'a' only when ?variant=a is present; without it, baseline renders unchanged.
import { useSyncExternalStore } from 'react';

export function readStaffLoginVariant() {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('variant');
  return raw && raw.trim().toLowerCase() === 'a' ? 'a' : null;
}

function subscribe(callback) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
}

export function useStaffLoginVariant() {
  return useSyncExternalStore(subscribe, readStaffLoginVariant, () => null);
}
