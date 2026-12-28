import { photo } from '../lib/api';
import { nameOf, type Lang } from '../lib/lang';
import { stagesOf, type Stage } from '../orders/orderFacts';
import { customizationName, organizationName } from './names';
import { requestContact, type CustomerRequest, type RequestStatus } from './sentRequests';
import { SENT_COPY } from './words/sent';

const STEPS: RequestStatus[] = ['pending', 'processing', 'shipped', 'completed'];

export type RequestFacts = {
  id: number; kind: 'custom' | 'wholesale' | 'repair';
  /** "Custom order" or "Wholesale request", and the same with its number. */
  kindText: string; name: string;
  status: { key: RequestStatus; text: string };
  /** Cancelled, rejected or closed: it has no stages any more. */
  stopped: boolean; stages: Stage[];
  sentOn: string;
  /** `name` is null for a product that was only described: then the `wish` is all there is. */
  products: { position: number; name: string | null; picture: string | null; quantity: number; wish: string | null }[];
  /** The price the store and the customer agreed on, once the request is accepted. */
  agreedPrice: number | null;
  /** What the customer had in mind. `perUnit`: for each product, not for the whole order. */
  budget: { amount: number; perUnit: boolean } | null;
  /** Wholesale only: null, or [], in a custom order. `date` is YYYY-MM-DD. */
  organization: string | null; organizationType: string | null; phone: string | null; city: string | null; date: string | null; extras: string[]; note: string | null;
  /** The reference photo the customer sent. */
  photo: string | null;
  /** Only for a repair. */
  repair: CustomerRequest['repair'] | null;
  /** Why the store said no; only on a rejected request, and not on every one. */
  reason: string | null;
  /** The store has accepted it and it is not delivered yet: the customer can ask the team to cancel it. */
  canAskToCancel: boolean;
  /** Where the customer writes about this request. */
  contact: string;
};

/** Everything the pages say about a sent request, worked out from the server's answer. */
export function requestFacts(request: CustomerRequest, lang: Lang): RequestFacts {
  const words = SENT_COPY[lang], { customer_status: status } = request, step = STEPS.indexOf(status);
  return {
    id: request.id, kind: request.type, kindText: words.types[request.type], name: `${words.types[request.type]} #${request.id}`,
    status: { key: status, text: words.statuses[status] },
    stopped: step < 0, stages: step < 0 ? [] : stagesOf(step, { new: request.created_at, ...request.stage_dates }, lang, words.statuses.pending),
    sentOn: request.created_at,
    products: request.items.map(({ position, product, product_name, quantity, description }) => ({
      position, name: (product ? nameOf(product, lang) : request.type === 'repair' ? words.box : product_name) || null, picture: product?.image_url ? photo(product.image_url) : null, quantity, wish: description || null,
    })),
    agreedPrice: request.agreed_price, budget: request.budget ? { amount: request.budget, perUnit: request.budget_basis === 'unit' } : null,
    organization: request.organization?.name || null, organizationType: request.organization?.type ? organizationName(request.organization.type, lang) : null,
    phone: request.contact?.phone || null, city: request.delivery?.city || null, date: request.delivery?.date || null,
    extras: (request.customizations ?? []).map((one) => customizationName(one, lang)), note: request.notes || null,
    photo: request.photo_url ? photo(request.photo_url) : null, repair: request.repair ?? null,
    reason: (status === 'rejected' && request.rejection_reason) || null,
    canAskToCancel: status === 'processing' || status === 'shipped', contact: requestContact(request.id),
  };
}
