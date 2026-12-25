import { api } from '../lib/api';
import { mine, useLoad } from '../lib/load';
import { useSession } from '../lib/session';

// The custom orders and wholesale requests that a customer has sent, for the orders page:
//
//   const { data: requests } = useSentRequests();   // undefined until they are here; [] when nothing was sent
//   <SentRequests />                                // the whole block, with its own heading, count, waiting, failure and retry
//
// Both read the same answer, so the page may use the hook to decide whether the customer has nothing at all, and the
// block apart from the orders: when one of the two fails, the other still shows. `reload('my:<id>:requests')` asks again.

export type RequestStatus = 'pending' | 'processing' | 'shipped' | 'completed' | 'cancelled' | 'rejected' | 'closed';
export type SentItem = {
  position: number; quantity: number; description: string | null;
  /** The name as it was when the request was sent; `product` is null for "other" and for a product that has left the shop. */
  product_name: string | null; product: { id: number; name: string; english_name: string | null; image_url: string | null } | null;
};
export type CustomerRequest = {
  id: number; type: 'custom' | 'wholesale'; customer_status: RequestStatus; items: SentItem[]; organization: { name: string } | null;
  agreed_price: number | null; photo_url: string | null; created_at: string; stage_dates: Partial<Record<'processing' | 'shipped' | 'completed', string | null>>; rejection_reason: string | null;
};

const load = () => api<{ data?: { special_orders?: CustomerRequest[] } }>('/customers/special-orders').then(({ data }) => {
  if (!Array.isArray(data?.special_orders)) throw new Error('useSentRequests: the answer has no list of requests');
  return data.special_orders;
});
/** `{ data, failed, error, busy, retry }`, as useLoad gives it. Asked again each time the orders page opens. */
export function useSentRequests() {
  return useLoad(useSession().user ? mine('requests') : null, load, 0);
}

/** Where the customer writes about one request: its conversation if there is one, otherwise a new message about it. */
export const requestContact = (id: number) => `/contact?request=${id}`;
