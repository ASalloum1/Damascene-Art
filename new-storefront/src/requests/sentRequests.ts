import { api } from '../lib/api';
import { mine, useLoad } from '../lib/load';
import { useSession } from '../lib/session';

// The custom orders and wholesale requests that a customer has sent. The orders and these are two answers: when one of
// them fails, the other still shows. `reload('my:<id>:requests')` asks again.

export type RequestStatus = 'pending' | 'processing' | 'shipped' | 'completed' | 'cancelled' | 'rejected' | 'closed';
export type SentItem = {
  position: number; quantity: number; description: string | null;
  /** The name as it was when the request was sent; `product` is null for "other" and for a product that has left the shop. */
  product_name: string | null; product: { id: number; name: string; english_name: string | null; image_url: string | null } | null;
};
export type CustomerRequest = {
  id: number; type: 'custom' | 'wholesale'; customer_status: RequestStatus; items: SentItem[];
  /** What the customer had in mind. `budget_basis` is null in a custom order and without a budget. */
  budget?: number | null; budget_basis?: 'total' | 'unit' | null;
  /** Only in a wholesale request. `date` is YYYY-MM-DD. `notes` come only with the customization `other`. */
  organization: { name: string; type?: string | null } | null; contact?: { name: string | null; phone: string | null } | null; delivery?: { date: string | null; city: string | null } | null; customizations?: string[]; notes?: string | null;
  /** Set once the store has accepted the request. */
  agreed_price: number | null; photo_url: string | null; created_at: string; updated_at?: string; stage_dates: Partial<Record<'processing' | 'shipped' | 'completed', string | null>>; rejection_reason: string | null;
};

const load = () => api<{ data?: { special_orders?: CustomerRequest[] } }>('/customers/special-orders').then(({ data }) => {
  if (!Array.isArray(data?.special_orders)) throw new Error('useSentRequests: the answer has no requests');
  return data.special_orders;
});
/** `{ data, failed, error, busy, retry }`, as useLoad gives it. The newest first. Asked again each time the page opens. */
export function useSentRequests() {
  return useLoad(useSession().user ? mine('requests') : null, load, 0);
}

/** Where the customer writes about one request: its conversation if there is one, otherwise a new message about it. */
export const requestContact = (id: number) => `/contact?request=${id}`;
