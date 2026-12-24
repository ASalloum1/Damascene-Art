import { countWords } from './countWords.mjs';
import { formatCurrency } from './staffCurrency.mjs';
import { dateTimeText } from './staffDateTime.mjs';
// Wording and state rules for the product-request surfaces approved in #86.
const OPEN_LINE_STATUSES = new Set(['pending', 'processing', 'partially_fulfilled', 'awaiting_purchase']);
const OPEN_REQUEST_STATUSES = new Set(['pending', 'processing']);

export const isLineOpen = (line) => OPEN_LINE_STATUSES.has(line.status);

export const isRequestOpen = (item) => (item.type === 'restock'
  ? Boolean(item.lines?.some(isLineOpen))
  : OPEN_REQUEST_STATUSES.has(item.status));

/** A quantity of pieces: «قطعتان», «3 قطع», "1 piece". `options` are those of countWords(). */
export const qtyText = (value, english, options) => countWords('piece', value, english ? 'en' : 'ar', options);

export const moneyText = (amount) => formatCurrency(amount || 0);

export function typeLabel(type, english) {
  if (type === 'restock') return english ? 'Restock' : 'طلب تعبئة';
  if (type === 'addition') return english ? 'Addition' : 'طلب إضافة';
  return english ? 'Edit' : 'طلب تعديل';
}

export function requestStatusLabel(item, english) {
  if (item.type === 'restock') {
    if (isRequestOpen(item)) return english ? 'Open' : 'مفتوح';
    return english ? 'Closed' : 'مغلق';
  }
  const labels = english
    ? { pending: 'Pending Review', processing: 'In Review', approved: 'Approved', linked: 'Linked to Catalog', rejected: 'Rejected' }
    : { pending: 'بانتظار المراجعة', processing: 'قيد المراجعة', approved: 'تم الاعتماد', linked: 'تم الربط بمنتج موجود', rejected: 'مرفوض' };
  return labels[item.status] || item.status;
}

export function lineStatusLabel(line, english) {
  if (line.status === 'partially_fulfilled') return english ? 'Partially Fulfilled (Open)' : 'تلبية جزئية (مفتوح)';
  if (line.status === 'awaiting_purchase') return english ? 'Awaiting Purchase' : 'بانتظار الشراء';
  if (line.status === 'fulfilled') return english ? 'Transfer Created' : 'تمت التلبية بتحويل';
  if (line.status === 'closed') {
    if ((line.transferred_quantity ?? 0) > 0) return english ? 'Closed (Partial)' : 'مغلق بعد تلبية جزئية';
    return english ? 'Closed Unfulfilled' : 'مغلق دون تلبية';
  }
  return english ? 'Pending Action' : 'بانتظار المعالجة';
}

export function requestTitle(item, english) {
  const fallback = english ? 'Product card' : 'بطاقة منتج';
  if (item.type === 'restock') return item.lines?.map((line) => line.product?.name || fallback).join(' · ') || fallback;
  if (item.type === 'modification') return item.product?.name || item.resolved_product?.name || item.proposal?.name || fallback;
  return item.proposal?.name || item.product?.name || item.resolved_product?.name || fallback;
}

export const requestImage = (item) => item.lines?.[0]?.product?.image
  || item.proposal?.image || item.product?.image || item.resolved_product?.image || '';

export const requestDateText = (item, english) => (item.created_at ? dateTimeText(item.created_at, english) : '');
