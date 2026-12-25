import { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useStoreRatingLink } from '../account/storeRating';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { orderFacts, type OrderFacts } from './orderFacts';
import { useOrder, type Order } from './orders';
import { ORDER_WORDS } from './words';

export type OneOrder = {
  /** `missing`: there is no such order, or it is another customer's. The server does not say which. */
  state: 'loading' | 'failed' | 'missing' | 'ready';
  order: Order | null; facts: OrderFacts | null; problem: string | null; retry: () => void;
};

/**
 * One order, by the number in the address (`Number(id)`; NaN is missing). Mount it anew for another number (`key={id}`).
 * `?rate=store`, which the email after a delivery adds, opens the question about the store; closing it
 * takes the word out of the address.
 */
export function useOneOrder(id: number): OneOrder {
  const { lang } = useLang();
  useTitle(ORDER_WORDS[lang].documentTitle);
  const { data: order, failed, missing, error, retry } = useOrder(id);
  const [query] = useSearchParams(), go = useNavigate();
  const leaveLink = useCallback(() => void go(`/orders/${id}`, { replace: true, preventScrollReset: true }), [go, id]);
  useStoreRatingLink({ asked: query.get('rate') === 'store', order: order ?? null, onClosed: leaveLink });
  const state = missing ? 'missing' : order ? 'ready' : failed ? 'failed' : 'loading';
  return { state, order: order ?? null, facts: order ? orderFacts(order, lang) : null, problem: state === 'failed' ? errorText(error, lang) : null, retry };
}
