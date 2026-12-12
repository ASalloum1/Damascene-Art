// PROTOTYPE ONLY (#244). Which staff variant is open, the forced data state, the
// request a notification link points at, and the in-memory list every variant edits.

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { buildStandInRequests, nextExecutionStatus, stamp } from './requestsModel.js';
import { appHref, setPrototypeParams, useLocationSearch } from './prototypeUrl.js';

// Round 3 (12 Dec 2026). The board is one design (owner, follow-ups 35 and 36). The request
// page's decision section has three variants (R1 to R3), each shown on the board's request
// page; the log has three variants of its figures strip and row (L1 to L3). The round-2 keys
// still open: C is R1, 3 is L1.
export const BOARD_VARIANTS = ['R1', 'R2', 'R3'];
export const LOG_VARIANTS = ['L1', 'L2', 'L3'];
export const STAFF_VARIANT_KEYS = [...BOARD_VARIANTS, ...LOG_VARIANTS];
const ALIASES = { C: 'R1', 3: 'L1' };
export const BOARD_VARIANT = 'R1';
export const LOG_VARIANT = 'L1';

export const STAFF_VARIANT_NAMES = {
  R1: { ar: 'اللوحة · صفحة الطلب: القرار لافتة أعلى الصفحة', en: 'Board · request page: decision band at the top' },
  R2: { ar: 'اللوحة · صفحة الطلب: القرار في رأس الصفحة', en: 'Board · request page: decision in the page header' },
  R3: { ar: 'اللوحة · صفحة الطلب: القرار خطّ زمني', en: 'Board · request page: decision as a timeline' },
  L1: { ar: 'السجلّ: ملخّص في سطر، وصفوف كشف حساب', en: 'Log: one-line summary, statement rows' },
  L2: { ar: 'السجلّ: مجموعتا أرقام، وصفوف بطاقات', en: 'Log: two figure groups, card rows' },
  L3: { ar: 'السجلّ: أرقام تصفّي، وصفوف خطّ زمني', en: 'Log: figures that filter, timeline rows' },
};

export const isLogVariant = (key) => LOG_VARIANTS.includes(key);
/** Which decision-section variant (1 to 3) a request page shows. */
export const decisionVariantOf = (prototype) => {
  if (!prototype) return 1;
  if (!isLogVariant(prototype.variant)) return Number(prototype.variant.slice(1));
  return [1, 2, 3].includes(prototype.decision) ? prototype.decision : 1;
};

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
const LAST_KEY = { board: `${SESSION_KEY}.board`, log: `${SESSION_KEY}.log` };

function rememberVariant(variant) {
  try {
    window.sessionStorage.setItem(SESSION_KEY, variant);
    window.sessionStorage.setItem(isLogVariant(variant) ? LAST_KEY.log : LAST_KEY.board, variant);
  } catch { /* storage blocked: URL only */ }
}

function rememberedVariant(key = SESSION_KEY) {
  if (!import.meta.env.DEV) return null;
  try {
    const value = window.sessionStorage.getItem(key);
    return STAFF_VARIANT_KEYS.includes(value) ? value : null;
  } catch {
    return null;
  }
}

/** The board or log variant last opened in this tab, so the page tabs keep the owner's choice. */
export const lastVariant = (view) => rememberedVariant(LAST_KEY[view]) ?? (view === 'log' ? LOG_VARIANT : BOARD_VARIANT);

function variantFromSearch(search) {
  if (!import.meta.env.DEV) return null;
  const raw = new URLSearchParams(search).get('variant')?.toUpperCase();
  const key = ALIASES[raw] ?? raw;
  return STAFF_VARIANT_KEYS.includes(key) ? key : null;
}

/** Forgets the remembered variant and drops the prototype params from the URL. */
export function exitPrototype() {
  try { window.sessionStorage.removeItem(SESSION_KEY); } catch { /* nothing remembered */ }
  setPrototypeParams({ variant: null, request: null, 'requests-state': null, 'log-period': null, 'board-tab': null, column: null, decision: null });
}

/**
 * @returns {null | { variant: string, state: string, requestKey: string | null, logPeriod: string | null,
 *   tab: 'before'|'execution'|null, column: string | null, decision: number | null, fromUrl: boolean }}
 */
export function useStaffRequestsPrototype() {
  const search = useLocationSearch();
  return useMemo(() => {
    const fromUrl = variantFromSearch(search);
    const variant = fromUrl ?? rememberedVariant();
    if (!variant) return null;
    if (fromUrl) rememberVariant(fromUrl);
    const params = new URLSearchParams(search);
    return {
      variant,
      state: params.get('requests-state') || 'ok',
      requestKey: params.get('request'),
      logPeriod: params.get('log-period'),
      tab: params.get('board-tab') === 'execution' ? 'execution' : params.get('board-tab') === 'before' ? 'before' : null,
      column: params.get('column'),
      decision: Number(params.get('decision')) || null,
      fromUrl: Boolean(fromUrl),
    };
  }, [search]);
}

export const setRequestsState = (value) => setPrototypeParams({ 'requests-state': value === 'ok' ? null : value });

/** The log's period stays in the URL, so it survives switching between the log variants. */
export const setLogPeriod = (key) => setPrototypeParams({ 'log-period': key });

/** Opens one request through the URL, the way a notification link would. */
export const openRequestParam = (key) => setPrototypeParams({ request: key });

/** The board's tab («قبل القرار» / «قيد التنفيذ») and, on phones, the column in view. */
export const setBoardTab = (tab) => setPrototypeParams({ 'board-tab': tab, column: null });
export const setBoardColumn = (column) => setPrototypeParams({ column });
/** The decision-section variant a request opened from the log shows. */
export const setDecisionVariant = (n) => setPrototypeParams({ decision: String(n) });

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

  /** «تم الشحن»: the next step on the online-order path. */
  const advance = useCallback((key) => save(key, (request) => ({
    status: nextExecutionStatus(request.status) ?? request.status,
    updated_at: stamp(),
  })), [save]);

  /** «تم التسليم» with the amount actually collected (#263): the request leaves the board. */
  const deliver = useCallback((key, amount) => save(key, () => {
    const at = stamp();
    return { status: 'completed', delivered_at: at, payments: [{ amount, at }], updated_at: at };
  }), [save]);

  /** The admin cancels an accepted request (68); the acceptance and its price stay. */
  const cancel = useCallback((key, reason) => save(key, {
    status: 'cancelled',
    cancellation: { at: stamp(), reason: reason || null },
  }), [save]);

  const startConversation = useCallback(async (key) => {
    await wait(500);
    const id = 30 + Math.floor(Math.random() * 60);
    patch(key, { support_conversation: { id, status: 'open', unread: 0 } });
    return id;
  }, []);

  return { list, markRead, markUnread, setStatus, accept, reject, close, advance, deliver, cancel, startConversation };
}

/** Badge count for the sidebar item: new or unread requests. */
export function useAttentionCount() {
  const list = useVisibleRequests();
  return useMemo(() => list.filter((r) => r.unread || r.status === 'new').length, [list]);
}
