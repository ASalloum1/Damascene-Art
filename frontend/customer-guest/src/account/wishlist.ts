import { useCallback, useSyncExternalStore } from 'react';
import { ApiError } from '../lib/answer';
import { api, toPiece, type Piece } from '../lib/api';
import { mine, put, reload, useLoad } from '../lib/load';
import { useSession } from '../lib/session';

/** A saved product. `row` is what the server removes. */
export type Wish = { row: number; piece: Piece };
type Row = { id: number; product: Parameters<typeof toPiece>[0] };
const toWish = ({ id, product }: Row): Wish => ({ row: id, piece: toPiece(product) });

const ask = (passive: boolean) => () => api<{ data: { wish_lists: Row[] } }>('/customers/wish-lists', { passive }).then((answer) => answer.data.wish_lists.map(toWish));
const askForPage = ask(false);
// The hearts read the list by themselves, once for each customer. That does not keep the session awake.
const askForHearts = ask(true);
const useKey = () => (useSession().user ? mine('wishlist') : null);

/** Presses that the server has not answered yet, by list and product: true saves, false removes. */
let pressed: ReadonlyMap<string, boolean> = new Map();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function press(id: string, saved: boolean | null) {
  const next = new Map(pressed);
  if (saved === null) next.delete(id); else next.set(id, saved);
  pressed = next;
  listeners.forEach((listener) => listener());
}

/** Saves or removes one product. The hearts show it at once, and what they had before again when the server refuses. */
export async function change(key: string, product: number, row: number | undefined) {
  const id = `${key}:${product}`;
  if (pressed.has(id)) return;
  press(id, row === undefined);
  try {
    let saved: Wish | null = null;
    if (row === undefined) saved = toWish((await api<{ data: { wish_list: Row } }>('/customers/wish-lists', { method: 'POST', body: { product_id: product } })).data.wish_list);
    // 404: it was already removed in another tab, so it is gone here too.
    else await api(`/customers/wish-lists/${row}`, { method: 'DELETE' }).catch((error: unknown) => { if (!(error instanceof ApiError && error.status === 404)) throw error; });
    // This also drops a list that left the server before the change. When no list is here yet, it is asked for again, and the press holds until it comes.
    let here = false;
    put<Wish[]>(key, (list) => { here = true; const others = list.filter((wish) => wish.piece.id !== product); return saved ? [saved, ...others] : others; });
    if (!here) await reload(key);
  } finally { press(id, null); }
}

/** Saves a product for the customer who has just signed in: a guest pressed its heart. */
export async function saveNow(product: number) {
  const key = mine('wishlist');
  if (key) await change(key, product, undefined);
}

/** One product's place in the signed-in customer's wishlist. `toggle` throws when the server refuses. */
export function useWish(product: number) {
  const key = useKey();
  const { data } = useLoad(key, askForHearts, Infinity);
  const next = useSyncExternalStore(subscribe, () => (key ? pressed.get(`${key}:${product}`) : undefined));
  const row = data?.find((wish) => wish.piece.id === product)?.row;
  // Before the list is here, or without it, a press only ever adds: the server keeps one row for each product.
  const toggle = useCallback(() => (key ? change(key, product, row) : Promise.resolve()), [key, product, row]);
  return { saved: next ?? row !== undefined, busy: next !== undefined, toggle };
}

/** The hearts' list did not arrive. Without it a saved product looks as if it were not saved, so the page of one product says so. */
export function useLostWishes() {
  const { data, failed, retry } = useLoad(useKey(), askForHearts, Infinity);
  return { lost: failed && !data, retry };
}

/** The whole list, without the products whose removal is on its way. Read again each time a page opens with it. */
export function useWishes() {
  const key = useKey();
  const { data, ...load } = useLoad(key, askForPage, 0);
  const waiting = useSyncExternalStore(subscribe, () => pressed);
  return { ...load, wishes: data?.filter((wish) => waiting.get(`${key}:${wish.piece.id}`) !== false) };
}
