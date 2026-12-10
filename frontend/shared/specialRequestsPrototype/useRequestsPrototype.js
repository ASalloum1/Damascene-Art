// PROTOTYPE ONLY (#244). Which staff variant is open, the forced data state, the
// request a notification link points at, and the in-memory list every variant edits.

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { buildStandInRequests } from './requestsModel.js';
import { appHref, readVariant, setPrototypeParams, useLocationSearch } from './prototypeUrl.js';

export const STAFF_VARIANT_KEYS = ['A', 'B', 'C'];

export const STAFF_VARIANT_NAMES = {
  A: { ar: 'تبويب في الرسائل', en: 'Tab in Messages' },
  B: { ar: 'صفحة مستقلة: جدول ولوحة جانبية', en: 'Own page: table and side panel' },
  C: { ar: 'صفحة مستقلة: لوحة مراحل', en: 'Own page: stage board' },
};

/** Where each variant lives in a staff app (Vite base `/admin/` or `/store/`). */
export function staffVariantHref(base, key, extra = {}) {
  return key === 'A'
    ? appHref(base, 'messages', { tab: 'requests', variant: 'A', ...extra })
    : appHref(base, 'special-requests', { variant: key, ...extra });
}

export const staffVariants = (base) => STAFF_VARIANT_KEYS.map((key) => ({
  key,
  name: STAFF_VARIANT_NAMES[key],
  href: staffVariantHref(base, key),
}));

export const REQUEST_STATES = [
  { value: 'ok', ar: 'بيانات تجريبية', en: 'Stand-in data' },
  { value: 'list-loading', ar: 'القائمة: تحميل', en: 'List: loading' },
  { value: 'list-empty', ar: 'القائمة: فارغة', en: 'List: empty' },
  { value: 'list-error', ar: 'القائمة: خطأ', en: 'List: error' },
  { value: 'save-error', ar: 'تغيير الحالة: يفشل', en: 'Status change: fails' },
  { value: 'photo-error', ar: 'الصور: لا تُحمَّل', en: 'Photos: fail to load' },
];

// Once a `?variant=` link is opened, the variant stays for this browser tab, so the
// owner can leave the page and come back through the sidebar or Messages as staff
// would. «إنهاء النموذج» in the bar forgets it. A tab that never opened a variant
// link sees the app unchanged.
const SESSION_KEY = 'damascene.prototype.special-requests.variant';

function rememberVariant(variant) {
  try { window.sessionStorage.setItem(SESSION_KEY, variant); } catch { /* storage blocked: URL only */ }
}

function rememberedVariant() {
  if (!import.meta.env.DEV) return null;
  try {
    const value = window.sessionStorage.getItem(SESSION_KEY);
    return STAFF_VARIANT_KEYS.includes(value) ? value : null;
  } catch {
    return null;
  }
}

/** Forgets the remembered variant and drops the prototype params from the URL. */
export function exitPrototype() {
  try { window.sessionStorage.removeItem(SESSION_KEY); } catch { /* nothing remembered */ }
  setPrototypeParams({ variant: null, request: null, 'requests-state': null, tab: null });
}

/**
 * @returns {null | { variant: 'A'|'B'|'C', state: string, requestKey: string | null, fromUrl: boolean }}
 */
export function useStaffRequestsPrototype() {
  const search = useLocationSearch();
  return useMemo(() => {
    const fromUrl = readVariant(search, STAFF_VARIANT_KEYS);
    const variant = fromUrl ?? rememberedVariant();
    if (!variant) return null;
    if (fromUrl) rememberVariant(fromUrl);
    const params = new URLSearchParams(search);
    return {
      variant,
      state: params.get('requests-state') || 'ok',
      requestKey: params.get('request'),
      fromUrl: Boolean(fromUrl),
    };
  }, [search]);
}

export const setRequestsState = (value) => setPrototypeParams({ 'requests-state': value === 'ok' ? null : value });

/** Opens one request through the URL, the way a notification link would. */
export const openRequestParam = (key) => setPrototypeParams({ request: key });

// In-memory list shared by every variant on the page (survives switching between
// B and C, resets on a full page load).
let requests = buildStandInRequests();
const listeners = new Set();

function update(transform) {
  requests = transform(requests);
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const readRequests = () => requests;

const patch = (key, changes) => update((list) => list.map((r) => (r.key === key ? { ...r, ...changes } : r)));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The stand-in list and its actions. `failSaves` makes status changes fail (save-error state). */
// A forced loading, empty or failed list has no requests, so every count (type tabs,
// sidebar and Messages badges) reads zero with it.
const NO_REQUESTS = [];
const LIST_WITHOUT_REQUESTS = new Set(['list-loading', 'list-empty', 'list-error']);

function useVisibleRequests() {
  const list = useSyncExternalStore(subscribe, readRequests, readRequests);
  const forced = new URLSearchParams(useLocationSearch()).get('requests-state');
  return LIST_WITHOUT_REQUESTS.has(forced) ? NO_REQUESTS : list;
}

export function useRequestsStore({ failSaves = false } = {}) {
  const list = useVisibleRequests();

  const markRead = useCallback((key) => {
    if (requests.find((r) => r.key === key)?.unread) patch(key, { unread: false });
  }, []);

  const markUnread = useCallback((key) => patch(key, { unread: true }), []);

  const setStatus = useCallback(async (key, status) => {
    await wait(650);
    if (failSaves) throw new Error('save-failed');
    patch(key, { status, unread: false, updated_at: new Date().toISOString() });
  }, [failSaves]);

  const startConversation = useCallback(async (key) => {
    await wait(500);
    const id = 30 + Math.floor(Math.random() * 60);
    patch(key, { support_conversation: { id, status: 'open', unread: 0 } });
    return id;
  }, []);

  return { list, markRead, markUnread, setStatus, startConversation };
}

/** Badge count for the sidebar item and the Messages tab: new or unread requests. */
export function useAttentionCount() {
  const list = useVisibleRequests();
  return useMemo(() => list.filter((r) => r.unread || r.status === 'new').length, [list]);
}
