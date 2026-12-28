import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { useSentRequests, type CustomerRequest } from '../requests/sentRequests';
import { CURRENT, useOrders, type Order } from './orders';
import { ORDER_WORDS } from './words';

/** One of the two answers. An answer that is here stays while it is asked for again, also when that fails. */
type Answer<T> = { state: 'loading' | 'failed' | 'ready'; all: T[]; problem: string | null; retry: () => void };
export type MyOrders = {
  /** Newest first, by the day they were placed. */
  orders: Answer<Order>;
  /** The orders on their way, and the ones that are over. */
  current: Order[]; past: Order[];
  /** Custom orders and wholesale requests, in the server's order: the newest first. When one of the two answers fails, the other still shows. */
  requests: Answer<CustomerRequest>;
  /** The customer has neither an order nor a request. Only known once the orders are here. */
  nothing: boolean;
};

/** Everything a customer has asked the store for. Behind sign-in (parts/Private). Sets the browser's title. */
export function useMyOrders(): MyOrders {
  const { lang } = useLang();
  useTitle(ORDER_WORDS[lang].documentTitle);
  const orders = useOrders(), requests = useSentRequests();
  const answer = <T>({ data, failed, error, retry }: { data?: T[]; failed: boolean; error: unknown; retry: () => void }): Answer<T> =>
    ({ state: data ? 'ready' : failed ? 'failed' : 'loading', all: data ?? [], problem: data || !failed ? null : errorText(error, lang), retry });
  const all = orders.data ?? [];
  return {
    orders: answer(orders), current: all.filter(({ status }) => CURRENT.has(status)), past: all.filter(({ status }) => !CURRENT.has(status)),
    requests: answer(requests), nothing: Boolean(orders.data) && !all.length && !requests.data?.length,
  };
}
