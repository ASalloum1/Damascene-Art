// What the expenses pages of the managers and the admin say about a vendor's invoice, and the order they show it in.
import { countWords } from '../countWords.mjs';
import { ageOf } from '../home/homeModel.mjs';

export const STATUS = { open: ['جارية', 'Open'], on_hold: ['معلّقة', 'On hold'], closed: ['مغلقة', 'Closed'] };
export const STATUS_BADGE = { open: 'info', on_hold: 'warning', closed: 'success' };
export const CATEGORIES = {
  supplies: ['مستلزمات', 'Supplies'],
  staff: ['موظفون', 'Staff'],
  transport: ['نقل', 'Transport'],
  misc: ['متفرقات', 'Other'],
};

export const labelOf = (labels, key, english) => labels[key]?.[english ? 1 : 0] ?? key;

/** The balance alone says what is owed. An invoice is closed by hand, whatever is left on it (#74). */
export const isOwed = (invoice) => Number(invoice.remaining_amount) > 0;

/** Nothing is left on it, and nobody closed it yet: «جارية» alone would look as if the payment had not worked. */
export const isPaid = (invoice) => !isOwed(invoice) && invoice.status !== 'closed';

/** An invoice whose next step is a payment. One on hold or closed waits for a decision first. */
export const canPay = (invoice) => isOwed(invoice) && invoice.status === 'open';

const received = (invoice) => new Date(invoice.received_at ?? 0).getTime();

/** What is owed first, the oldest on top because it has waited longest. Then the rest, the newest first. */
export function owedFirst(invoices) {
  const waits = (invoice) => isOwed(invoice) && invoice.status !== 'closed';
  return invoices.toSorted((a, b) => waits(b) - waits(a)
    || (waits(a) ? received(a) - received(b) || a.id - b.id : received(b) - received(a) || b.id - a.id));
}

/** «منذ 14 يوماً» for goods received a day ago or more, otherwise null. */
export function daysOwed(invoice, now, english) {
  const age = ageOf(invoice.received_at, now, english ? 'en' : 'ar');
  return age?.late ? age.text : null;
}

/** «على 3 فواتير، أقدمها منذ 14 يوماً», or null when nothing is owed. */
export function owedText(invoices, now, english) {
  const owed = invoices.filter(isOwed);
  if (!owed.length) return null;
  const oldest = owed.reduce((a, b) => (received(b) < received(a) ? b : a));
  const count = countWords('invoice', owed.length, english ? 'en' : 'ar', { afterPreposition: true });
  const age = daysOwed(oldest, now, english);
  const on = english ? `On ${count}` : `على ${count}`;
  if (!age) return on;
  if (owed.length === 1) return english ? `${on}, from ${age}` : `${on}، ${age}`;
  return english ? `${on}, the oldest from ${age}` : `${on}، أقدمها ${age}`;
}

/** Everything that happened to an invoice in one list, the newest first: money, notes, and when it was held, closed or reopened. */
export function entriesOf(invoice) {
  const of = (kind, list) => (list ?? []).map((entry) => ({ ...entry, kind, at: entry.created_at ?? entry.paid_at }));
  return [...of('payment', invoice.payments), ...of('discount', invoice.discounts), ...of('note', invoice.notes),
    ...(invoice.status_changes ?? []).map((change) => ({ id: change.id, kind: 'status', at: change.changed_at, status: change.status_after, reason: change.hold_reason_after }))]
    .sort((a, b) => new Date(b.at ?? 0) - new Date(a.at ?? 0));
}
