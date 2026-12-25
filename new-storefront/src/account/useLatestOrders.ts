import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { orderFacts, type OrderFacts } from '../orders/orderFacts';
import type { useOrders } from '../orders/orders';

const SHOWN = 3;
/** `coupon` is the code that was used. `pictures`: one for each product that has one, without repeats; one can still fail to load. */
export type LatestOrder = OrderFacts & { to: string; coupon: string | null; pictures: string[] };

/** The three newest orders of the customer, and how many there are. */
export function useLatestOrders({ data, failed, error, retry }: ReturnType<typeof useOrders>) {
  const { lang } = useLang();
  return {
    state: data ? (data.length ? 'some' as const : 'none' as const) : failed ? 'failed' as const : 'loading' as const,
    problem: !data && failed ? errorText(error, lang) : null, retry, total: data?.length ?? 0,
    latest: (data ?? []).slice(0, SHOWN).map((order): LatestOrder => {
      const facts = orderFacts(order, lang);
      return { ...facts, to: `/orders/${order.id}`, coupon: order.coupon_name || null, pictures: [...new Set(facts.products.flatMap(({ picture }) => picture ?? []))] };
    }),
  };
}
