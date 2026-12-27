// What the «دعم العملاء» tab derives from a conversation: its linked record, who waits and the claim groups.

import { holdsPhone, holdsWords } from '../searchText.mjs';

const LINKED_RECORD_LABELS = {
  order: ['طلب', 'Order'],
  return_request: ['إرجاع', 'Return'],
  special_order: ['طلب مخصص', 'Custom order'],
  product_review: ['تقييم المنتج', 'Product review'],
  store_rating: ['تقييم المتجر', 'Store rating'],
};

// Custom orders, wholesale requests and restoration requests share `special_order`; `order_type`
// tells them apart. A custom order keeps the label above.
const ORDER_TYPE_LABELS = {
  wholesale: ['طلب جملة', 'Wholesale request'],
  restoration: ['طلب ترميم', 'Restoration request'],
};

export function linkedRecordLabel(record, english) {
  if (!record) return null;
  const labels = (record.type === 'special_order' ? ORDER_TYPE_LABELS[record.order_type] : null)
    ?? LINKED_RECORD_LABELS[record.type] ?? LINKED_RECORD_LABELS.special_order;
  return `${labels[english ? 1 : 0]} ${record.reference}`;
}

/** An open conversation whose last word is the customer's waits for an answer. */
export const waitsForUs = (conv) => conv.status !== 'closed' && conv.last_message?.sender_role === 'customer';

const saidAt = (conv) => Date.parse(conv.last_message_at ?? '') || 0;

// Who waits comes first, the longest on top; the answered ones follow, the newest on top.
const inTurn = (a, b) => waitsForUs(b) - waitsForUs(a) || (waitsForUs(a) ? saidAt(a) - saidAt(b) : saidAt(b) - saidAt(a)) || a.id - b.id;

/** A customer waits for this person's answer: the conversation is nobody's yet, or claimed by them. */
export const waitsForMe = (conv, currentUserId) => waitsForUs(conv) && (!conv.claimed_by || Number(conv.claimed_by.id) === Number(currentUserId));

/** The conversations whose customer waits for this person, the longest wait first. */
export function waitForAnswer(items, currentUserId) {
  return items.filter((conv) => waitsForMe(conv, currentUserId)).sort(inTurn);
}

/** Whether the typed words, or a phone number, are in the conversation as the list knows it. */
export function matchesSupport(conv, typed) {
  const { customer } = conv;
  return holdsPhone([customer?.phone], typed)
    || holdsWords([conv.subject, customer?.full_name, customer?.email, conv.claimed_by?.full_name, conv.last_message?.body], typed);
}

/** The inbox grouped by what needs doing: waiting to be claimed, claimed by you, with a colleague, closed. */
export function supportGroups(items, currentUserId) {
  const me = Number(currentUserId);
  const open = items.filter((c) => c.status !== 'closed').sort(inTurn);
  return [
    { key: 'unclaimed', title: ['تنتظر الاستلام', 'Waiting to be claimed'], items: open.filter((c) => !c.claimed_by) },
    { key: 'mine', title: ['مستلمة منك', 'Claimed by you'], items: open.filter((c) => c.claimed_by && Number(c.claimed_by.id) === me) },
    { key: 'others', title: ['مع زميل', 'With a colleague'], items: open.filter((c) => c.claimed_by && Number(c.claimed_by.id) !== me) },
    { key: 'closed', title: ['مغلقة', 'Closed'], items: items.filter((c) => c.status === 'closed'), collapsible: true },
  ];
}
