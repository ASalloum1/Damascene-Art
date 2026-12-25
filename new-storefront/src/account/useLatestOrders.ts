import { errorText } from '../lib/answer';
import { useLang, type Lang } from '../lib/lang';
import { orderFacts, type Stage } from '../orders/orderFacts';
import { CURRENT, type Order, type useOrders } from '../orders/orders';
import { requestFacts } from '../requests/requestFacts';
import type { CustomerRequest, useSentRequests } from '../requests/sentRequests';

/** An order, or a custom order. `pieces`: its products, with the customer's own words where there is no picture. */
export type LatestOrder = {
  key: string; to: string; number: string; custom: boolean; going: boolean; stages: Stage[]; status: { key: string; text: string };
  /** The day that says the most about it: of its delivery, or else the day it was placed. */
  day: string; pieces: { key: number; name: string; picture: string | null; wish?: string | null }[];
};
const ofOrder = (order: Order, lang: Lang): LatestOrder => {
  const facts = orderFacts(order, lang);
  return { key: `o${facts.id}`, to: `/orders/${facts.id}`, number: facts.number, custom: false, going: facts.current, stages: facts.stages, status: facts.status, day: facts.over.day, pieces: facts.products.map(({ id, name, picture }) => ({ key: id, name, picture })) };
};
const ofRequest = (request: CustomerRequest, lang: Lang): LatestOrder => {
  const facts = requestFacts(request, lang), { key } = facts.status;
  return { key: `r${facts.id}`, to: `/orders?request=${facts.id}`, number: `#${facts.id}`, custom: true, going: key === 'pending' || CURRENT.has(key as 'new'), stages: facts.stages, status: facts.status, day: facts.sentOn,
    pieces: facts.products.map((one) => ({ key: one.position, name: one.name ?? facts.kindText, picture: one.picture ?? (facts.products.length === 1 ? facts.photo : null), wish: one.wish })) };
};
const progress = ({ stages }: LatestOrder) => stages.findIndex(({ here }) => here);
const newest = (a: LatestOrder, b: LatestOrder) => Date.parse(b.day) - Date.parse(a.day);

/** The order that matters now: of those on their way the one that has come the furthest, or else the last one. Custom orders count too. */
export function useLatestOrders(orders: ReturnType<typeof useOrders>, requests: ReturnType<typeof useSentRequests>) {
  const { lang } = useLang();
  const all = [...(orders.data ?? []).map((one) => ofOrder(one, lang)), ...(requests.data ?? []).map((one) => ofRequest(one, lang))];
  const going = all.filter((one) => one.going).sort((a, b) => progress(b) - progress(a) || newest(a, b));
  const waits = [orders, requests].some(({ data, failed }) => !data && !failed), failed = [orders, requests].find((one) => !one.data && one.failed);
  const first = going[0] ?? all.toSorted(newest)[0];
  return {
    // Which of them comes first is known only when both answers are here. Without one of them nobody can say that nothing is on its way: an order that is stays in sight, with the `problem`.
    state: waits ? 'loading' as const : failed && !going.length ? 'failed' as const : first ? 'some' as const : 'none' as const,
    problem: failed ? errorText(failed.error, lang) : null, retry: () => { for (const one of [orders, requests]) if (!one.data) one.retry(); },
    first: first ?? null, others: Math.max(0, going.length - 1),
  };
}
