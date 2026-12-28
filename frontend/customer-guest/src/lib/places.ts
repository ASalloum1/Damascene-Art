import { useLocation } from 'react-router';

/** «منتج باسمك» in the menu: the custom order, with the window of the shop's products open from the start. */
export const WITH_YOUR_NAME = '/custom-order?type=custom&choose=product';
export const choosesProduct = (search: string) => new URLSearchParams(search).get('choose') === 'product';

// Where sign-in leads back to. It travels in the state of the history entry, so a reload keeps it and no link can set it.
// A guest's "add to cart" goes with it, and the product whose heart they pressed (`save`): that is done after sign-in, and forgotten when they go elsewhere instead.
// `chat`: they came from the assistant, which is open again when they are back.
export type WayBack = { from?: string; add?: { product: number; count: number }; save?: number; chat?: true };
/** A page of this site, or null: never an address somewhere else. */
export function safePlace(place: unknown): string | null {
  if (typeof place !== 'string' || !place.startsWith('/')) return null;
  // "/a/..//b" is a page of this site that is called "//b": read once more, that is another site.
  try { const url = new URL(place, location.origin); return url.origin === location.origin && !url.pathname.startsWith('//') ? `${url.pathname}${url.search}${url.hash}` : null; } catch { return null; }
}

function safeWay(way: unknown): WayBack {
  const { from, add, save, chat } = (way ?? {}) as { from?: unknown; add?: { product?: unknown; count?: unknown }; save?: unknown; chat?: unknown }, place = safePlace(from), product = Number(add?.product), count = Number(add?.count), saved = Number(save);
  return { ...(place && { from: place }), ...(product > 0 && count > 0 && { add: { product, count } }), ...(saved > 0 && { save: saved }), ...(chat === true && { chat }) };
}

/** The pages of signing in themselves: from them a customer goes on to where they were going before, not back to an emailed link. */
const ENTRY = new Set(['/login', '/login/google', '/register', '/check-email', '/activate', '/forgot-password', '/reset-password', '/confirm-email']);
/** What a link to sign-in takes along from the page it stands on. */
export const wayIn = ({ pathname, search, state }: { pathname: string; search: string; state?: unknown }): WayBack => (ENTRY.has(pathname.replace(/\/+$/, '')) ? safeWay(state) : { from: `${pathname}${search}` });

/** The page that asked for sign-in, for the pages on the way there: give `state` to every link between those pages. `to` is where the customer goes once signed in. */
export function useWayBack() {
  const state = safeWay(useLocation().state);
  return { ...state, state, to: state.add ? '/cart' : state.from ?? '/account' };
}

// An emailed link opens a new tab, which knows nothing of the one that asked for it. What that customer wanted waits in the
// browser for sign-in, as long as the longest of those links is valid (a day, ADR 0055), and is forgotten when somebody signs in.
const KEPT = 'damascene.sign-in.kept-way.v1', DAY = 86_400_000;
export function keepWay(way: WayBack, now = Date.now()) {
  try { if (way.from || way.add || way.chat) localStorage.setItem(KEPT, JSON.stringify({ ...safeWay(way), until: now + DAY })); else localStorage.removeItem(KEPT); } catch { /* without storage the customer comes to the account page */ }
}
export function keptWay(now = Date.now()): WayBack {
  try { const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as { until?: number } | null; return kept?.until && kept.until > now ? safeWay(kept) : {}; } catch { return {}; }
}
export const forgetWay = () => keepWay({});

// What Google adds to the address of /login/google when it sends the customer back (ADR 0057). It is taken out before
// the site starts, so the one-time code is never in the address bar while the page works, nor in the history, nor in
// the Referer header of the page's own requests.
const RETURN_PATH = /^\/login\/google\/*$/;
const PAGE_BEFORE = 'damascene.google.page-before.v1';
export type GoogleAnswer = { state: string; code: string } | { problem: string };
let answer: GoogleAnswer | null = null;

/** Before leaving for Google: a new document opens on the way back, so the state of the history entry is gone by then. */
export function rememberPageBeforeGoogle(way: WayBack) {
  try { sessionStorage.setItem(PAGE_BEFORE, JSON.stringify(way)); } catch { /* without storage the customer comes back to the account page */ }
}

function pageBeforeGoogle() {
  try {
    const page: unknown = JSON.parse(sessionStorage.getItem(PAGE_BEFORE) ?? 'null');
    sessionStorage.removeItem(PAGE_BEFORE);
    return safeWay(page);
  } catch { return {}; }
}

export function captureGoogleReturn() {
  const { pathname, search } = location;
  if (!RETURN_PATH.test(pathname) || !search) return;
  const query = new URLSearchParams(search), state = query.get('state'), code = query.get('code'), error = query.get('error');
  // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
  answer = error ? { problem: error === 'access_denied' ? 'cancelled' : 'google_unavailable' } : state && code ? { state, code } : null;
  history.replaceState({ usr: pageBeforeGoogle(), key: 'default' }, '', '/login/google'); // `usr` is where React Router keeps a page's state
}

/** Google's answer, or null when this visit brought none. It is given once. */
export function takeGoogleReturn() {
  const taken = answer;
  answer = null;
  return taken;
}
