import type { Lang } from '../lib/lang';
import { addressLine, agreedWithStore, courierPrice, CURRENT, orderDay, pastDay, paymentOf, productName, productPicture, stageDays, statusOf, type Order } from './orders';
import { ORDER_STATUS, SHIPPING, type OrderStatus } from './words';

const STAGES = ['new', 'processing', 'shipped', 'completed'] as const;
/** `day` is an ISO time, or null: a stage that is reached can have no day, and one that is not reached never has one. */
export type Stage = { key: (typeof STAGES)[number]; text: string; reached: boolean; here: boolean; day: string | null };
/**
 * The four stages of an order, which a custom order goes through too. `step` is 0 to 3. Nothing comes after the last
 * one, so an order there is not "here now": all four are behind it. `first` is another name for the first stage.
 */
export const stagesOf = (step: number, days: Partial<Record<string, string | null>>, lang: Lang, first?: string): Stage[] => STAGES.map((key, at) => {
  const here = at === step && key !== 'completed';
  return { key, text: at === 0 && first ? first : ORDER_STATUS[key][lang], reached: at < step || (at === step && !here), here, day: (at <= step && days[key]) || null };
});

/** One product of an order. `each` is what one unit cost. `returned` counts the units a branch accepted back. */
export type OrderedProduct = { id: number; productId: number | null; name: string; picture: string | null; quantity: number; each: number; sum: number; returned: number };

/**
 * The amounts of an order, in dollars. Null: there is no such amount. `total` never holds the courier's price, which is
 * paid apart from it; `withCourier` is both together. `shipping` and `wrapping` are inside the total of an older order.
 */
export type OrderAmounts = { products: number; discount: number | null; shipping: number | null; wrapping: number | null; total: number; courier: number | null; withCourier: number | null };

export type OrderFacts = {
  id: number; number: string; status: { key: OrderStatus; text: string };
  /** On its way: new, being prepared or shipped. */
  current: boolean;
  /** Cancelled, returned or refused at delivery: it has no stages any more. */
  stopped: boolean; stages: Stage[];
  placedOn: string;
  /** The day that says the most about an order that is over: of its delivery, or else of the order itself. */
  over: { delivered: boolean; day: string };
  units: number; products: OrderedProduct[]; amounts: OrderAmounts;
  /** Outside Syria: the store agrees on the shipping and the payment with the customer, so no courier collects money. */
  abroad: boolean;
  /** How it is paid; that the store will be in touch about it; or null when it is not recorded. */
  payment: string | null; address: string | null;
  canSendInvoice: boolean;
  /** Delivered, or returned with a request: there is something to say or to ask about returning it. */
  returns: boolean;
};

const above = (amount: number) => (amount > 0 ? amount : null);
/** Everything the pages say about an order, worked out from the server's answer. */
export function orderFacts(order: Order, lang: Lang): OrderFacts {
  const status = statusOf(order), abroad = agreedWithStore(order), courier = courierPrice(order);
  // An order leaves only after its terms are agreed, and how it is paid is not recorded.
  const waits = abroad && (order.status === 'new' || order.status === 'processing');
  return {
    id: order.id, number: order.order_number, status: { key: order.status, text: status[lang] },
    current: CURRENT.has(order.status), stopped: status.step < 0, stages: status.step < 0 ? [] : stagesOf(status.step, stageDays(order), lang),
    placedOn: orderDay(order), over: pastDay(order),
    units: order.items_count,
    products: order.product_carts.map((line) => ({
      id: line.id, productId: line.product_id, name: productName(line, lang), picture: productPicture(line),
      quantity: line.count, each: line.sum_price / line.count, sum: line.sum_price, returned: line.returned_ordinals?.length ?? 0,
    })),
    amounts: {
      products: order.subtotal, discount: above(order.discount), shipping: above(order.shipping_cost), wrapping: above(order.wrapping_cost), total: order.total_price,
      courier, withCourier: courier === null ? null : Math.round((order.total_price + courier) * 100) / 100,
    },
    abroad, payment: waits ? SHIPPING[lang].abroad : abroad ? null : paymentOf(order, lang),
    address: order.shipping && addressLine(order.shipping, lang),
    canSendInvoice: order.status !== 'cancelled',
    returns: order.status === 'completed' || (order.status === 'returned' && Boolean(order.return_request)),
  };
}
