// PROTOTYPE ONLY (#244). Which staff variant is open, the forced data state, the
// request a notification link points at, and the in-memory list every variant edits.

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { buildStandInRequests, nextExecutionStatus, stamp } from './requestsModel.js';
import { appHref, readVariant, setPrototypeParams, useLocationSearch } from './prototypeUrl.js';

// The owner approved the board (C, 11 Dec 2026) and the log's period ledger (3, #257);
// the other variants were deleted. The page shows the board or the log by the variant.
export const BOARD_VARIANT = 'C';
export const LOG_VARIANT = '3';
export const STAFF_VARIANT_KEYS = [BOARD_VARIANT, LOG_VARIANT];

export const STAFF_VARIANT_NAMES = {
  C: { ar: 'لوحة الطلبات (معتمدة)', en: 'Request board (approved)' },
  3: { ar: 'السجلّ (معتمد)', en: 'Log (approved)' },
};

export const isLogVariant = (key) => key === LOG_VARIANT;

/** Every variant lives on the admin's requests page (Vite base `/admin/`). */
export function staffVariantHref(base, key, extra = {}) {
  return appHref(base, 'special-requests', { variant: key, ...extra });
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
  { value: 'save-error', ar: 'الحفظ: يفشل', en: 'Saving: fails' },
  { value: 'photo-error', ar: 'الصور: لا تُحمَّل', en: 'Photos: fail to load' },
];

// Once a `?variant=` link is opened, the variant stays for this browser tab, so the
// owner can leave the page and come back through the sidebar as staff would.
// «إنهاء النموذج» in the bar forgets it. A tab that never opened a variant link sees
// the app unchanged.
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
  setPrototypeParams({ variant: null, request: null, 'requests-state': null, 'log-period': null });
}

/**
 * @returns {null | { variant: 'C'|'3', state: string, requestKey: string | null, logPeriod: string | null, fromUrl: boolean }}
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
      logPeriod: params.get('log-period'),
      fromUrl: Boolean(fromUrl),
    };
  }, [search]);
}

export const setRequestsState = (value) => setPrototypeParams({ 'requests-state': value === 'ok' ? null : value });

/** The log's period stays in the URL, so it survives switching between the log variants. */
export const setLogPeriod = (key) => setPrototypeParams({ 'log-period': key });

/** Opens one request through the URL, the way a notification link would. */
export const openRequestParam = (key) => setPrototypeParams({ request: key });

// In-memory list shared by every variant on the page (survives switching between the
// board and the log, resets on a full page load).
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

const find = (key) => requests.find((r) => r.key === key);
const patch = (key, changes) => update((list) => list.map((r) => (r.key === key ? { ...r, ...changes } : r)));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// A forced loading, empty or failed list has no requests, so every count (the type
// tabs and the sidebar badge) reads zero with it.
const NO_REQUESTS = [];
const LIST_WITHOUT_REQUESTS = new Set(['list-loading', 'list-empty', 'list-error']);

function useVisibleRequests() {
  const list = useSyncExternalStore(subscribe, readRequests, readRequests);
  const forced = new URLSearchParams(useLocationSearch()).get('requests-state');
  return LIST_WITHOUT_REQUESTS.has(forced) ? NO_REQUESTS : list;
}

/**
 * The stand-in list and its actions. `failSaves` makes every save fail (save-error state).
 * Every change is stamped with the prototype's clock (`stamp()`), so a request decided now
 * lands in the log's current week and month.
 */
export function useRequestsStore({ failSaves = false } = {}) {
  const list = useVisibleRequests();

  const save = useCallback(async (key, changes, ms = 650) => {
    await wait(ms);
    if (failSaves) throw new Error('save-failed');
    patch(key, typeof changes === 'function' ? changes(find(key)) : changes);
  }, [failSaves]);

  const markRead = useCallback((key) => {
    if (find(key)?.unread) patch(key, { unread: false });
  }, []);

  const markUnread = useCallback((key) => patch(key, { unread: true }), []);

  /** One of the stages before the decision. */
  const setStatus = useCallback((key, status) => save(key, { status, unread: false, updated_at: stamp() }), [save]);

  /** Accepted at the price agreed with the customer: the request starts «قيد التجهيز». */
  const accept = useCallback((key, price) => save(key, {
    status: 'processing',
    unread: false,
    decision: { kind: 'accepted', at: stamp(), price },
  }), [save]);

  const reject = useCallback((key, reason) => save(key, {
    status: 'rejected',
    unread: false,
    decision: { kind: 'rejected', at: stamp(), reason: reason || null },
  }), [save]);

  /** Ended before acceptance by the customer or the inquiry, not declined by the store. */
  const close = useCallback((key, reason) => save(key, {
    status: 'closed',
    unread: false,
    decision: { kind: 'closed', at: stamp(), reason: reason || null },
  }), [save]);

  /** The next step on the online-order path (قيد التجهيز، تم الشحن، تم التسليم). */
  const advance = useCallback((key) => save(key, (request) => ({
    status: nextExecutionStatus(request.status) ?? request.status,
    updated_at: stamp(),
  })), [save]);

  /** An amount actually collected from the customer for this request. */
  const recordPayment = useCallback((key, amount) => save(key, (request) => ({
    payments: [...(request.payments ?? []), { amount, at: stamp() }],
  })), [save]);

  const startConversation = useCallback(async (key) => {
    await wait(500);
    const id = 30 + Math.floor(Math.random() * 60);
    patch(key, { support_conversation: { id, status: 'open', unread: 0 } });
    return id;
  }, []);

  return { list, markRead, markUnread, setStatus, accept, reject, close, advance, recordPayment, startConversation };
}

/** Badge count for the sidebar item: new or unread requests. */
export function useAttentionCount() {
  const list = useVisibleRequests();
  return useMemo(() => list.filter((r) => r.unread || r.status === 'new').length, [list]);
}
