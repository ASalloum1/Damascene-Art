import { photo } from './api';

export type Line = {
  id: number; count: number; current_unit_price: number; current_sum_price: number; in_stock: boolean; quantity_available: boolean;
  max_quantity: number; customer_visible: boolean;
  /** Both are null once the store has deleted the product: the line stays in the cart until the customer removes it. */
  product_id: number | null; product: { id: number; name: string; english_name: string | null; image: string | null; images?: string[] } | null;
};
type Prices = { price_review_required?: boolean; price_review_token?: string | null };
export type Cart = Prices & {
  items_count: number; subtotal: number; discount: number; total: number; product_carts: Line[]; cart?: { coupon_name: string | null } | null;
  payment_method?: string; payment_method_label?: string; payment_method_label_en?: string;
};
/** The cart as every change of it answers. */
export type ChangedCart = Prices & { coupon_name?: string | null; total_price_before_coupon: number | string | null; total_price_after_coupon: number | string | null; product_carts: Line[] };

/** What a change answered is the cart from now on: it needs no second question, which could fail and leave the old one on the page. */
export function cartAfter(now: Cart, answer: ChangedCart): Cart {
  const subtotal = Number(answer.total_price_before_coupon ?? 0), total = Number(answer.total_price_after_coupon ?? 0);
  return {
    ...now, items_count: answer.product_carts.reduce((sum, line) => sum + line.count, 0), subtotal, discount: Math.round((subtotal - total) * 100) / 100, total,
    price_review_required: answer.price_review_required, price_review_token: answer.price_review_token, product_carts: answer.product_carts, cart: { ...now.cart, coupon_name: answer.coupon_name ?? null },
  };
}

export const linePicture = ({ product }: Line) => { const from = product?.images?.[0] ?? product?.image; return from ? photo(from) : null; };
/** The customer can buy it in some quantity now. */
export const onSale = (line: Line) => line.in_stock && line.customer_visible;
/** Lines whose quantity has to change before an order. What is no longer sold does not count here: the checkout names it and offers the other ways to get it (ADR 0056). */
export const tooMany = (lines: Line[]) => byProduct(lines).filter(({ rows: [line], count }) => onSale(line) && (!line.quantity_available || count > line.max_quantity));
/** The customer sees one line for each product; an old cart can hold several. Deleted products have no number, so each of them stays by itself. */
export const byProduct = (lines: Line[]) => [...Map.groupBy(lines, (line) => line.product_id ?? -line.id)].map(([key, rows]) => ({ key, rows, count: rows.reduce((sum, row) => sum + row.count, 0) }));
