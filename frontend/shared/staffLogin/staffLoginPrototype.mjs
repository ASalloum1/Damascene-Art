// Prototype-only (#276, branch prototype/276-staff-login).
// Reads and updates ?variant=a|b|c on /staff/login while preserving other params such as ?next=.
import { useSyncExternalStore } from 'react';

export const STAFF_LOGIN_VARIANTS = [
  { key: null, label: 'Baseline', name: { ar: 'الشكل الحالي', en: 'Current baseline' } },
  { key: 'a', label: 'A', name: { ar: 'لوحة مقسومة (#250)', en: 'Split panel (#250)' } },
  { key: 'b', label: 'B', name: { ar: 'واجهة ممتدة', en: 'Full-bleed split' } },
  { key: 'c', label: 'C', name: { ar: 'ورقة عمل مركّزة', en: 'Focused sheet' } },
];

const VALID_KEYS = new Set(['a', 'b', 'c']);
const CHANGE_EVENT = 'damascene:staff-login-variant-change';

export function readStaffLoginVariant() {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('variant');
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  return VALID_KEYS.has(normalized) ? normalized : null;
}

export function setStaffLoginVariant(nextKey) {
  if (typeof window === 'undefined') return;
  const normalized = typeof nextKey === 'string' ? nextKey.trim().toLowerCase() : null;
  const url = new URL(window.location.href);
  if (normalized && VALID_KEYS.has(normalized)) {
    url.searchParams.set('variant', normalized);
  } else {
    url.searchParams.delete('variant');
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(callback) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('popstate', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('popstate', callback);
  };
}

export function useStaffLoginVariant() {
  return useSyncExternalStore(subscribe, readStaffLoginVariant, () => null);
}
