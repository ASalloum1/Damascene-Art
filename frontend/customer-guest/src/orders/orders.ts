import { countryName } from '@shared/countries.mjs';
import { ApiError, api, photo } from '../lib/api';
import type { Lang } from '../lib/lang';
import { mine, put, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { ORDER_STATUS, type OrderStatus } from './words';

/** The product as it was when it was ordered. Many have no English name, and the picture can be gone from the server. */
export type OrderProduct = { name?: string | null; english_name?: string | null; image?: string | null; product_id?: number; id?: number; category?: { id: number; name: string } | null };
/** `returned_ordinals`: the units a branch accepted back (#297). They stay in the order and are never offered for return again. */
export type OrderLine = { id: number; product_id: number | null; product_name?: string | null; count: number; sum_price: number; product: OrderProduct | null; returned_ordinals?: number[] };
/** `status` is `open` or `closed`; an item's is `requested`, `promised`, `received`, `retained` or `rejected`. */
export type ReturnRequest = {
  id?: number; reference_code: string; status: string; submitted_at?: string | null; closed_at?: string | null;
  items?: { id: number; product_cart_id?: number; unit_ordinal: number; status: string; reason?: string; note?: string | null; product?: { name: string; image?: string | null } | null }[];
};
/** `ends_on` is the last day (YYYY-MM-DD) by the store's calendar. Only a delivered order inside Syria has a window. */
export type ReturnWindow = { ends_on: string | null; ends_at?: string | null; open: boolean };
export type Order = {
  id: number; order_number: string; status: OrderStatus; placed_at: string | null; created_at: string; updated_at?: string; shipped_at?: string | null; delivered_at: string | null;
  payment_method: string; payment_method_label: string; payment_method_label_en: string;
  /** `items_count` counts the units, `products_count` the different products. */
  items_count: number; products_count?: number;
  /** `subtotal` is before the discount and `total_price` after it. `shipping_cost` and `wrapping_cost` are above 0 only on an older order, and are inside its total. */
  subtotal: number; discount: number; shipping_cost: number; wrapping_cost: number; total_price: number; coupon_name?: string | null;
  note?: string | null; secondary_phone?: string | null; customer?: { email?: string; first_name?: string; last_name?: string; phone?: string | null } | null;
  /** False only when the address is outside Syria; true without an address. */
  is_domestic?: boolean; store_review?: { rating: number; status: string } | null;
  shipping: {
    street: string | null; city: string | null; country: string | null; zip_code?: string | null; recipient_name?: string | null; recipient_phone?: string | null;
    agreed_shipping_price: number | string | null; pay_courier_separately: boolean;
  } | null;
  /** A step that is reached can still have no date. `return_request` comes only with one order, not with all of them. */
  product_carts: OrderLine[]; tracking_steps?: { key: string; date: string | null }[]; return_request?: ReturnRequest | null; return_window?: ReturnWindow | null;
};

export const orderDay = (order: Order) => order.placed_at ?? order.created_at;
/** A delivered order shows the day it was delivered; any other past order the day it was placed, so neither reads as the other (#297). */
export const pastDay = (order: Order) => (order.status === 'completed' && order.delivered_at ? { delivered: true, day: order.delivered_at } : { delivered: false, day: orderDay(order) });
export const CURRENT = new Set<OrderStatus>(['new', 'processing', 'shipped']);
export const statusOf = (order: Order) => ORDER_STATUS[order.status] ?? ORDER_STATUS.new;
export const productName = (line: OrderLine, lang: Lang) => (lang === 'en' && line.product?.english_name) || line.product?.name || line.product_name || '';
export const productPicture = (line: OrderLine) => (line.product?.image ? photo(line.product.image) : null);
export const paymentOf = (order: Order, lang: Lang) => (lang === 'ar' ? order.payment_method_label : order.payment_method_label_en);
export const stageDays = (order: Order) => Object.fromEntries((order.tracking_steps ?? []).filter((step) => step.date).map((step) => [step.key, step.date]));

const ARABIC = /[\u0600-\u06FF]/;
/** Street, city, postal code and country, with the Arabic comma only when the address itself is Arabic. */
export function addressLine(shipping: Order['shipping'], lang: Lang) {
  const parts = [shipping?.street, shipping?.city, shipping?.zip_code, countryName(shipping?.country, lang)].filter((part): part is string => Boolean(part));
  return parts.join(lang === 'ar' && parts.some((part) => ARABIC.test(part)) ? '، ' : ', ');
}
/**
 * Abroad the store agrees on shipping and payment with the customer, so no courier collects money and "cash on
 * delivery" is only what the checkout saved. An older order can have been paid in another way, or have its shipping
 * inside the total. The invoice has the same rule (OrderInvoiceMail).
 */
export const agreedWithStore = (order: Order) => order.is_domestic === false && order.payment_method === 'cash_on_delivery' && !(Number(order.shipping_cost) > 0);
/** What the courier takes for the shipping, apart from the order's total, or null. An older order has its fee inside the total. */
export const courierPrice = (order: Order) => (order.shipping?.pay_courier_separately && order.shipping.agreed_shipping_price != null ? Number(order.shipping.agreed_shipping_price) : null);

type Orders = { data: { orders: Order[] } };
/** The newest first. An answer without the list is a failure, not an empty list. */
export const loadOrders = () => api<Orders>('/customers/orders').then((answer) => {
  if (!Array.isArray(answer.data?.orders)) throw new Error('Missing orders');
  return answer.data.orders.toSorted((a, b) => Date.parse(orderDay(b)) - Date.parse(orderDay(a)));
});
export const useOrders = () => useLoad(useSession().user ? mine('orders') : null, loadOrders, 0);

const place = (id: number) => `order:${id}`;
export function useOrder(id: number) {
  const answer = useLoad(useSession().user && id > 0 ? mine(place(id)) : null, () => api<{ data: { order: Order } }>(`/customers/orders/${id}`).then(({ data }) => {
    if (!data?.order) throw new Error('Missing order details');
    return data.order;
  }), 0);
  return { ...answer, missing: !(id > 0) || (answer.error instanceof ApiError && answer.error.status === 404) };
}
const change = (id: number, part: Partial<Order>) => { const key = mine(place(id)); if (key) put<Order>(key, (order) => ({ ...order, ...part })); };

/** Asks for the order's invoice again (#382) and gives the address it is going to. */
export async function sendInvoice(id: number) {
  try {
    return (await api<{ data: { email: string } }>(`/customers/orders/${id}/invoice`, { method: 'POST' })).data.email;
  } catch (error) {
    // Cancelled while the page was open: it shows the order as it is now.
    if (error instanceof ApiError && error.code === 'order_cancelled') change(id, { status: 'cancelled' });
    throw error;
  }
}

export type ReturnItem = { product_cart_id: number; unit_ordinal: number; reason: string; note: string | null };
export async function askForReturn(id: number, items: ReturnItem[]) {
  try {
    const { data } = await api<{ data: { request: ReturnRequest } }>(`/customers/orders/${id}/return-requests`, { method: 'POST', body: { items } });
    if (!data?.request?.reference_code) throw new Error('Missing return reference');
    change(id, { return_request: data.request });
    return data.request;
  } catch (error) {
    const ended = windowEnded(error);
    if (ended) change(id, { return_window: { ends_on: ended, open: false } });
    throw error;
  }
}
/** The return window ended while the page was open: its last day, or null for any other refusal. */
export function windowEnded(error: unknown): string | null {
  if (!(error instanceof ApiError) || !(error.body.errors as { return_window?: unknown } | undefined)?.return_window) return null;
  return (error.body.return_window as ReturnWindow | undefined)?.ends_on ?? null;
}
