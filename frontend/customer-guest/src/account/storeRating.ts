import { useEffect, useSyncExternalStore } from 'react';
import { api, type MyReview, type ReviewRules } from '../lib/api';
import { customerSession, onCustomerSession } from '../lib/customer';
import { mine, reload, useLoad } from '../lib/load';
import { useSession } from '../lib/session';

/** An order as GET /customers/orders gives it, or as the server suggests it: then without a status, because only a received order is suggested. */
export type RateableOrder = { id: number; order_number: string; status?: string; store_review?: Rating | null };
export type Rating = { rating: number; status: string };
type Asked = RateableOrder & { fromEmail?: boolean };
/**
 * `prompt` is an order the customer opened from their orders, or from the email that asks for its rating. `emailLink`
 * says that this visit came from such an email: 'open' until the customer closes its window, then 'closed'. In both,
 * the site asks about no order by itself, nor while a page is open that asked for quiet. `rated` and `dismissed` are of
 * this visit.
 */
type State = { owner: number | null; prompt: Asked | null; emailLink: 'open' | 'closed' | null; rated: Record<number, Rating & { seen?: boolean }>; dismissed: Record<number, true>; quiet: number };

// A delivered order and a returned one were both received (ADR 0031).
const RECEIVED = new Set(['completed', 'returned']);
export const wasReceived = ({ status }: RateableOrder) => status === undefined || RECEIVED.has(status);

const customer = () => customerSession().user?.id ?? null;
const fresh = (): State => ({ owner: customer(), prompt: null, emailLink: null, rated: {}, dismissed: {}, quiet: 0 });
let state = fresh();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const update = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };
// It all belongs to one customer.
onCustomerSession(() => { if (customer() !== state.owner) update({ ...fresh(), quiet: state.quiet }); });
const useRatingState = () => useSyncExternalStore(subscribe, () => state);

const DISMISSED = 'damascene.storeFeedback.dismissed.v1.';
const wasDismissed = (order: number) => { try { return localStorage.getItem(`${DISMISSED}${order}`) === '1'; } catch { return false; } };
function dismiss(order: number) {
  try { localStorage.setItem(`${DISMISSED}${order}`, '1'); } catch { /* without storage it stays closed for this visit */ }
  update({ dismissed: { ...state.dismissed, [order]: true } });
}

// An order in progress, a form, signing in, and a product's page, which asks for a review itself: no question at all.
const AWAY = /^\/(cart|checkout|confirmation|products|custom-order|repair|scene-editor|contact|addresses|login|register|check-email|activate|forgot-password|reset-password|confirm-email)(\/|$)/i;
// Every received order has its own button for it there.
const WITH_BUTTON = /^\/(orders|tracking)(\/|$)/i;
/** Whether the question may stand on this page. `opened`: the customer pressed a button for it, or came from the email that asks. */
export const asksOn = (pathname: string, opened: boolean) => !AWAY.test(pathname) && (opened || !WITH_BUTTON.test(pathname));

/** The end of an order's number: «0280» of ORD-20261221-0280. No two orders share it, and «طلباتي» shows it at the end of the whole number. Any other number stays as it is. */
export const shortNumber = (order: string) => /^[A-Z]+-\d{8}-(\d+)$/.exec(order)?.[1] ?? order;

type Suggested = { order: RateableOrder | null; rules: ReviewRules & { store_text_max: number } };
/**
 * What the rating window asks about, or null: an order the customer opened first, then the one the server suggests,
 * unless it was put off or answered. The suggestion is asked for once for each customer; without it every page still works.
 */
export function useRatingWindow() {
  const { user } = useSession();
  const { data } = useLoad(user && mine('store-rating'), () => api<{ data: Suggested }>('/customers/store-feedback/pending').then((answer) => answer.data), Infinity);
  const { owner, prompt, emailLink, rated, dismissed, quiet } = useRatingState();
  if (!user || owner !== user.id) return null;
  const suggested = data?.order;
  const order = prompt ?? (suggested && !quiet && !emailLink && !dismissed[suggested.id] && !wasDismissed(suggested.id) && !rated[suggested.id]?.seen ? suggested : null);
  return order && { order, opened: order === prompt, rated: rated[order.id] ?? null, most: data?.rules.store_text_max };
}

const change = ({ id, order_number, status, store_review }: RateableOrder): Asked => ({ id, order_number, status, store_review });
let asker: HTMLElement | null = null;
/** The button that opened the window: the keyboard goes back to it afterwards. Null when an email or the site itself did. */
export const askedFrom = () => asker;
/** Opens the window for an order, from a button that the customer pressed. */
export function askAbout(order: RateableOrder) {
  asker = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
  update({ prompt: change(order) });
}
export function closeWindow() {
  asker = null;
  // Closing the window of an email also means: do not ask about this order by yourself later.
  if (state.prompt?.fromEmail) { dismiss(state.prompt.id); update({ emailLink: 'closed' }); }
  update({ prompt: null });
}
/** «Not now»: a window that opened by itself stays closed for this order. The orders page can still open it. */
export const putOff = (order: number, opened: boolean) => (opened ? closeWindow() : dismiss(order));
/** The customer has read the thanks. */
export function closeThanks(order: number) {
  update({ rated: { ...state.rated, [order]: { ...state.rated[order], seen: true } } });
  if (state.prompt?.id === order) closeWindow();
}

// A server that says nothing is a failure too: the customer keeps what they wrote and can try again.
const PATIENCE = 20_000;
export async function sendRating(order: number, rating: number, text: string) {
  const { data: { review } } = await api<{ data: { review?: MyReview } }>('/customers/store-feedback', { method: 'POST', body: { order_id: order, rating, text }, signal: AbortSignal.timeout(PATIENCE) });
  update({ rated: { ...state.rated, [order]: { rating: review?.rating ?? rating, status: review?.status ?? 'pending' } } });
  const reviews = mine('reviews');
  if (reviews) void reload(reviews);
}

/** The rating of an order: the one sent on this visit, or the one that came with the order. */
export const useRatingOf = (order: RateableOrder) => useRatingState().rated[order.id] ?? order.store_review ?? null;

/** A received order (delivered or returned) has a rating of the store's service, or can be given one. `ask` belongs on a <button>. */
export function useOrderRating(order: RateableOrder): { received: boolean; rating: Rating | null; ask: () => void } {
  const rating = useRatingOf(order);
  return { received: wasReceived(order), rating, ask: () => askAbout(order) };
}

/** While this page is open, the site does not lay its question over it by itself. For pages with their own button for it. */
export function useNoQuestions() {
  useEffect(() => { update({ quiet: state.quiet + 1 }); return () => update({ quiet: state.quiet - 1 }); }, []);
}

/**
 * Opens the rating window for the order an email asks about (/orders/12?rate=store), whichever order the site would ask
 * about by itself. `order` is null until it has loaded. `onClosed` runs once the customer has closed the window, to take
 * the request out of the address: a reload before that opens the window again, and nothing does after it.
 */
export function useStoreRatingLink({ asked, order, onClosed }: { asked: boolean; order: RateableOrder | null; onClosed: () => void }) {
  const { user } = useSession();
  const { owner, emailLink } = useRatingState();
  const ready = asked && owner !== null && owner === user?.id, closed = ready && emailLink === 'closed';
  useEffect(() => {
    if (!ready || closed) return;
    const next = order && { ...change(order), fromEmail: true };
    // An order read again without a change is a new object, and must not start this over.
    if (state.emailLink !== 'open' || JSON.stringify(next) !== JSON.stringify(state.prompt)) { asker = null; update({ emailLink: 'open', prompt: next }); }
  }, [ready, closed, order]);
  useEffect(() => { if (closed) onClosed(); }, [closed, onClosed]);
}
