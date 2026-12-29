import { nameOf, type Lang } from '../lib/lang';
import { byProduct, linePicture, onSale, type Cart, type Line } from '../lib/cart';
import { CHECKOUT, LIMIT } from './checkoutWords';
import { CART_CODES, SOLD_OUT } from './words';

/** A sentence with one link in it: `before`, the link, `after`. */
export type LinkedText = { before: string; link: { text: string; to: string }; after: string };
const linked = (text: string, to: string): LinkedText => { const [before, link, after] = text.split(/[[\]]/); return { before, link: { text: link, to }, after }; };

export const limitHint = (product: number, most: number, lang: Lang) => linked(LIMIT[lang].hint(most), contactPlace(product));
export const contactPlace = (product?: number | null) => (product ? `/contact?product=${product}` : '/contact');

type Refused = { product_id: number | null; name: string };
type Over = Refused & { max_quantity: number };
/** What stopped an order: products that are not there in that quantity, or a quantity over the limit of one order. */
export type Refusal = { items: Refused[]; limits?: undefined } | { items?: undefined; limits: Over[] };
/** The server repeats a product that was added twice. Deleted ones have no number. */
export const once = (items: Refused[]) => items.filter(({ product_id: id }, at) => id === null || items.findIndex((one) => one.product_id === id) === at);
export const soldOutIn = (lines: Line[]) => once(lines.filter((line) => !onSale(line)).map((line) => ({ product_id: line.product_id, name: line.product?.name ?? '' })));

export const lineName = ({ product }: Line, lang: Lang) => (product && nameOf(product, lang)) || CHECKOUT[lang].unavailableProduct;

/** One product that is being ordered. In dollars. */
export type ProductToOrder = {
  id: number; name: string; picture: string | null; quantity: number;
  /** What one unit costs, when there are several. */
  each: number | null;
  /** Null for a sold-out product, which has no price now. */
  sum: number | null; soldOut: string | null;
  /** The quantity is over what one order may have. */
  overLimit: string | null;
  /** The quantity is at the most that one order may have, or over it, and somebody who needs more can ask. */
  atLimit: LinkedText | null;
};
export type ToOrder = {
  products: ProductToOrder[];
  /** All the units, counted: 12. */
  units: number;
  /** `before`: without the discount, null when there is none. Shipping is never in the total: the customer pays it to the courier. */
  before: number | null; discount: number | null; total: number;
};
export function toOrder(cart: Cart, refusal: Refusal | null, lang: Lang): ToOrder {
  const lines = cart.product_carts, limits = new Map(refusal?.limits?.map((one) => [one.product_id, one.max_quantity])), some = cart.discount > 0;
  return {
    products: byProduct(lines).map(({ key: id, rows: all, count: quantity }) => {
      const [line] = all, limit = limits.get(id) ?? line.max_quantity;
      const sold = onSale(line), asks = quantity >= limit && sold && !refusal?.items && (line.quantity_available || limits.has(id));
      return {
        id, name: lineName(line, lang), picture: linePicture(line), quantity, each: sold && quantity > 1 ? line.current_unit_price : null,
        sum: sold ? all.reduce((sum, one) => sum + one.current_sum_price, 0) : null, soldOut: sold ? null : SOLD_OUT[lang].now,
        overLimit: sold && quantity > limit ? LIMIT[lang].over(limit) : null, atLimit: asks ? limitHint(id, limit, lang) : null,
      };
    }),
    units: cart.items_count, before: some ? cart.subtotal : null, discount: some ? cart.discount : null, total: cart.total,
  };
}

/** Why the order cannot be placed as it is, the products it is about, and the ways on. */
export type Stopped = { title: string; products: { key: string; name: string; limit: string | null }[]; ways: (LinkedText | string)[]; toCart: { text: string; to: string } };
export function stopped(refusal: Refusal, lines: Line[], lang: Lang): Stopped {
  const words = CHECKOUT[lang], refused: (Refused & { max_quantity?: number })[] = refusal.items ?? refusal.limits;
  const lineOf = (id: number | null) => lines.find((line) => line.product_id === id);
  // Lowering a quantity cannot help when they are all sold out.
  const soldOut = Boolean(refusal.items?.every((item) => { const line = lineOf(item.product_id); return line && !onSale(line); }));
  return {
    title: soldOut ? SOLD_OUT[lang].section : words.quantities,
    products: refused.map((item, at) => {
      const line = lineOf(item.product_id);
      return { key: String(item.product_id ?? `gone-${at}`), name: line ? lineName(line, lang) : item.name, limit: item.max_quantity === undefined ? null : LIMIT[lang].over(item.max_quantity) };
    }),
    ways: !refusal.items ? [] : soldOut ? soldOutWays(refusal.items.map((item) => item.product_id), lines, lang)
      : [linked(`${CART_CODES.insufficient_stock[lang === 'ar' ? 0 : 1]} ${LIMIT[lang].less}`, contactPlace(refusal.items.length === 1 ? refusal.items[0].product_id : null))],
    toCart: { text: soldOut ? words.toCart : words.toCartQuantity, to: '/cart' },
  };
}
/** Remove them, order them as a custom order in the cart's quantities, or ask for everything together. */
function soldOutWays(products: (number | null)[], lines: Line[], lang: Lang) {
  const words = SOLD_OUT[lang], { remove, order } = products.length === 1 ? words.one : words.several;
  // The store no longer makes a product it hid or deleted.
  const made = byProduct(lines.filter((line) => line.customer_visible && products.includes(line.product_id)));
  return [
    remove,
    ...(made.length ? [linked(order, `/custom-order?product=${made.map(({ key }) => key).join(',')}&quantity=${made.map(({ count }) => count).join(',')}`)] : []),
    linked(words.together, contactPlace(products.length === 1 ? products[0] : null)),
  ];
}
