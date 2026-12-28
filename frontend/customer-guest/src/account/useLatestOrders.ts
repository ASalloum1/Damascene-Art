import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { ofOrder, ofRequest, type Item } from '../my-orders/items';
import type { useOrders } from '../orders/orders';
import type { useSentRequests } from '../requests/sentRequests';

const progress = ({ stages }: Item) => stages.findIndex(({ here }) => here);
const newest = (a: Item, b: Item) => Date.parse(b.day) - Date.parse(a.day);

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
