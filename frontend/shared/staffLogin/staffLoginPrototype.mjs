// Prototype-only (#276, branch prototype/276-staff-login).
// Reads and updates ?variant=a|b|c and ?prefs=1|2|3 on /staff/login while preserving other params (e.g. ?next=).
import { useSyncExternalStore } from 'react';

export const STAFF_LOGIN_SWITCHER_ITEMS = [
  { id: 'baseline', variant: null, prefs: null, label: 'Baseline', name: { ar: 'الشكل الحالي', en: 'Current baseline' } },
  { id: 'a1', variant: 'a', prefs: '1', label: 'A1', name: { ar: 'في اللوحة الكحلية', en: 'In brand panel' } },
  { id: 'a2', variant: 'a', prefs: '2', label: 'A2', name: { ar: 'شريط علوي رفيع', en: 'Slim top bar' } },
  { id: 'a3', variant: 'a', prefs: '3', label: 'A3', name: { ar: 'أسفل النموذج', en: 'Under form' } },
];

export const LEGACY_VARIANT_META = {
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

export function setStaffLoginSelection(nextVariant, nextPrefs = null) {
  if (typeof window === 'undefined') return;
  const variant = typeof nextVariant === 'string' ? nextVariant.trim().toLowerCase() : null;
  const prefs = typeof nextPrefs === 'string' ? nextPrefs.trim() : null;
  const url = new URL(window.location.href);
  if (variant && VALID_VARIANTS.has(variant)) {
    url.searchParams.set('variant', variant);
    if (variant === 'a' && prefs && VALID_PREFS.has(prefs)) {
      url.searchParams.set('prefs', prefs);
    } else {
      url.searchParams.delete('prefs');
    }
  } else {
    url.searchParams.delete('variant');
    url.searchParams.delete('prefs');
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
