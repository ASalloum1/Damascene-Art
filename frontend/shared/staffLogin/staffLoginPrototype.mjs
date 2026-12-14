// Prototype-only (#276, branch prototype/276-staff-login).
// Switcher cycles Baseline <-> A (A1 default); ?prefs=2|3 and ?variant=b|c remain reachable by URL.
import { useSyncExternalStore } from 'react';

export const STAFF_LOGIN_SWITCHER_ITEMS = [
  { id: 'baseline', variant: null, label: 'Baseline', name: { ar: 'الشكل الحالي', en: 'Current baseline' } },
  { id: 'a', variant: 'a', label: 'A', name: { ar: 'لوحة مقسومة (#250)', en: 'Split panel (#250)' } },
];

export const LEGACY_URL_META = {
  a2: { label: 'A2', name: { ar: 'شريط علوي رفيع', en: 'Slim top bar' } },
  a3: { label: 'A3', name: { ar: 'أسفل النموذج', en: 'Under form' } },
  b: { label: 'B', name: { ar: 'واجهة ممتدة', en: 'Full-bleed split' } },
  c: { label: 'C', name: { ar: 'ورقة عمل مركّزة', en: 'Focused sheet' } },
};

const VALID_VARIANTS = new Set(['a', 'b', 'c']);
const VALID_PREFS = new Set(['1', '2', '3']);
const CHANGE_EVENT = 'damascene:staff-login-variant-change';

export function readStaffLoginVariant() {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('variant');
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  return VALID_VARIANTS.has(normalized) ? normalized : null;
}

export function readStaffLoginPrefs() {
  if (typeof window === 'undefined') return '1';
  const raw = new URLSearchParams(window.location.search).get('prefs');
  if (!raw) return '1';
  const normalized = raw.trim();
  return VALID_PREFS.has(normalized) ? normalized : '1';
}

export function setStaffLoginSelection(nextVariant) {
  if (typeof window === 'undefined') return;
  const variant = typeof nextVariant === 'string' ? nextVariant.trim().toLowerCase() : null;
  const url = new URL(window.location.href);
  url.searchParams.delete('prefs');
  if (variant && VALID_VARIANTS.has(variant)) {
    url.searchParams.set('variant', variant);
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

export function useStaffLoginPrefs() {
  return useSyncExternalStore(subscribe, readStaffLoginPrefs, () => '1');
}
