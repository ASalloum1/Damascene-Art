// The words of a product request on the list, in the panel and in its messages (#86, #404).
import { countWords } from './countWords.mjs';
import { lineStatusLabel, moneyText, requestStatusLabel } from './productRequestLabels.js';
import { lineNeedsDecision, lineState, needsDecision, requestChanges } from './requestModel.mjs';

export const TYPE_WORDS = {
  restock: { one: ['تعبئة', 'Restock'], many: ['طلبات تعبئة', 'Restock Requests'] },
  addition: { one: ['إضافة', 'Addition'], many: ['طلبات إضافة', 'Addition Requests'] },
  modification: { one: ['تعديل', 'Edit'], many: ['طلبات تعديل', 'Edit Requests'] },
};

// Orange needs somebody, blue is on its way or will be bought, green is done; a line that was closed is over and quiet.
const LINE_VARIANTS = { pending: 'warning', partially_fulfilled: 'warning', awaiting_purchase: 'info', moving: 'info', fulfilled: 'success', closed: 'default' };
const REQUEST_VARIANTS = { pending: 'warning', processing: 'warning', approved: 'success', linked: 'success', rejected: 'danger' };

const lineBadge = (state, line, english) => ({
  text: state === 'moving' ? (english ? 'Transfer Under Way' : 'التحويل جارٍ') : lineStatusLabel(line, english),
  variant: LINE_VARIANTS[state] ?? 'default',
});

/** The state of one product of a refill request, for a Badge. */
export const lineStateBadge = (line, english) => lineBadge(lineState(line), line, english);

/** The state of a whole request, for a Badge. `state` is that of `requestProgress`. */
export function requestStateBadge(item, state, english) {
  if (item.type !== 'restock') return { text: requestStatusLabel(item, english), variant: REQUEST_VARIANTS[item.status] ?? 'default' };
  return lineBadge(state, item.lines?.find((line) => lineState(line) === state) ?? { status: 'closed' }, english);
}

/** What an open request waits for, for somebody who does not decide about it; null once it is closed. With `line`, what
 *  that one product of a refill waits for. */
export function waitingFor(item, state, english, line = null) {
  if (state === 'moving') return english ? 'Until the pieces arrive' : 'بانتظار وصول القطع';
  if (!(line ? lineNeedsDecision(line) : needsDecision(item))) return null;
  if (item.type === 'restock') return english ? 'With the Stores Manager' : 'عند مدير المتاجر';
  return english ? 'With the Stores Manager or the Online Manager' : 'عند مدير المتاجر أو مدير المتجر الإلكتروني';
}

/** What a decision did, for the message after it. */
export function decisionText({ number }, decision, english) {
  if (decision === 'reject') return english ? `Request ${number} was rejected and the reason saved.` : `رُفض الطلب ${number} وحُفظ السبب.`;
  if (decision === 'link') return english ? `Request ${number} was linked to a product, and its pieces were added.` : `رُبط الطلب ${number} بمنتج موجود وأُضيفت كميته.`;
  return english ? `Request ${number} was approved.` : `اعتُمد الطلب ${number}.`;
}

const FIELDS = { name: ['الاسم', 'Name'], price: ['السعر', 'Price'], details: ['المواصفات', 'Details'], category: ['التصنيف', 'Category'], photos: ['الصور', 'Photos'] };
export const changedFieldName = (field, english) => FIELDS[field][english ? 1 : 0];

/** «السعر، الصور» / "Price, Photos". A decided request no longer says what it changed. */
export function changedFieldsText(item, english) {
  const fields = requestChanges(item).map(({ field }) => changedFieldName(field, english));
  return fields.join(english ? ', ' : '، ') || (english ? 'Product card' : 'بطاقة المنتج');
}

/** «$95» as `from`, «$110» as `to`; photos have only `to`: how many come and how many go. */
export function changeText({ field, from, to, added, removed }, english) {
  const lang = english ? 'en' : 'ar';
  const none = '—';
  if (field === 'price') return { from: from == null ? none : moneyText(from), to: moneyText(to) };
  if (field === 'category') {
    const name = (category) => (category ? (english && category.name_en) || category.name : (english ? 'Uncategorized' : 'غير مصنف'));
    return { from: name(from), to: name(to) };
  }
  if (field !== 'photos') return { from: from || none, to: to || none };
  const photos = (count) => countWords('photo', count, lang);
  const parts = [
    added ? (english ? `${photos(added)} added` : `تُضاف ${photos(added)}`) : null,
    removed ? (english ? `${photos(removed)} removed` : `تُحذف ${photos(removed)}`) : null,
  ].filter(Boolean);
  return { from: none, to: parts.join(english ? ', ' : '، ') || (english ? 'Another order or primary photo' : 'ترتيب آخر أو صورة أساسية أخرى') };
}
