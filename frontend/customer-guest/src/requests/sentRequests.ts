import { api } from '../lib/api';
import { mine, put, useLoad } from '../lib/load';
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
  id: number; type: 'custom' | 'wholesale' | 'repair'; customer_status: RequestStatus; items: SentItem[];
  /** What the customer had in mind. `budget_basis` is null in a custom order and without a budget. */
  budget?: number | null; budget_basis?: 'total' | 'unit' | null;
  /** Only in a wholesale request. `date` is YYYY-MM-DD. `notes` come only with the customization `other`. */
  organization: { name: string; type?: string | null } | null; contact?: { name: string | null; phone: string | null } | null; delivery?: { date: string | null; city: string | null } | null; customizations?: string[]; notes?: string | null;
  /** Set once the store has accepted the request. */
  agreed_price: number | null; photo_url: string | null; created_at: string; updated_at?: string; stage_dates: Partial<Record<'processing' | 'shipped' | 'completed', string | null>>; rejection_reason: string | null;
  /** Only in a request to repair a box: the photo, the photo with a line around the broken place, and the suggested picture, where they are. */
  repair?: { photo: string; marked: string | null; result: string | null };
};
/** To the server a repair is a custom order with a mark (decisions/0061): `items` is empty, and the mark holds the note and the pictures. */
export type SentRequestAnswer = Omit<CustomerRequest, 'type' | 'repair'> & {
  type: 'custom' | 'wholesale'; restoration: { note: string | null; pictures: { kind: 'original' | 'marked' | 'proposal'; url: string }[] } | null;
};
export function toRequest({ restoration, ...request }: SentRequestAnswer): CustomerRequest {
  if (!restoration) return request;
  const at = Object.fromEntries(restoration.pictures.map(({ kind, url }) => [kind, url]));
  return {
    ...request, type: 'repair', repair: { photo: at.original, marked: at.marked ?? null, result: at.proposal ?? null },
    items: [{ position: 1, quantity: 1, description: restoration.note, product_name: null, product: null }],
  };
}

export const loadRequests = () => api<{ data?: { special_orders?: SentRequestAnswer[] } }>('/customers/special-orders').then(({ data }) => {
  if (!Array.isArray(data?.special_orders)) throw new Error('useSentRequests: the answer has no requests');
  return data.special_orders.map(toRequest);
});
/** `{ data, failed, error, busy, retry }`, as useLoad gives it. The newest first. Asked again each time the page opens. */
export function useSentRequests() {
  return useLoad(useSession().user ? mine('requests') : null, loadRequests, 0);
}

/** What was just sent stands in the list at once, before the list is asked again. */
export function keepRequest(sent: CustomerRequest) {
  const key = mine('requests');
  if (key) put<CustomerRequest[]>(key, (was) => [sent, ...was.filter(({ id }) => id !== sent.id)]);
}

/** Where the customer writes about one request: its conversation if there is one, otherwise a new message about it. */
export const requestContact = (id: number) => `/contact?request=${id}`;
