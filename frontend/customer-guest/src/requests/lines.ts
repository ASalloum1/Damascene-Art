import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import type { KeyboardEvent } from 'react';
import { api, newestFirst, toPiece, type Piece } from '../lib/api';
import { amountTyped } from '../lib/field';

// The product lines that a custom order and a wholesale request share, and the checks of each step. The rules are the
// server's (StoreSpecialOrderRequest).

export type RequestKind = 'custom' | 'wholesale';
/** `asked`: a sold-out product the form was opened for, until it arrives. A `gone` one is no longer in the shop, so asking again would fail too. */
type Asked = { id: number; status: 'loading' | 'failed' | 'gone' };
/** `choice` stays apart from `product`: a line without a choice yet and an "other" line both have no product. */
export type RequestLine = { key: string; choice: '' | 'product' | 'other'; product: Piece | null; quantity: string; description: string; asked?: Asked };
export type RequestForm = {
  lines: RequestLine[]; orgName: string; orgType: string; phone: string; city: string; date: string;
  budget: string; basis: 'total' | 'unit'; customizations: string[]; notes: string; photo: File | null;
};
/** What is wrong, by the name of its words in words/request.ts, so that it follows a change of language. A line's own are `<key>.product|quantity|description`. */
export type RequestTrouble = 'required' | 'budgetInvalid' | 'phoneInvalid' | 'deliveryDatePast' | 'customizationOtherRequired' | 'photoError' | 'lineChooseProduct' | 'lineDescribeOther' | 'lineWholesaleMin' | 'quantityInvalid' | 'pictureWishMissing' | 'pictureChangeMissing' | 'pictureWishTooLong';
export type Troubles = Record<string, RequestTrouble>;

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_LINES = 20;
export const MAX_QUANTITY = 99999;
export const TEXT_MAX = 2000;
/** The most characters that a field takes. */
export const FIELD_MAX = { orgName: 120, phone: 30, city: 80, notes: TEXT_MAX };
/** From here on the customer sees how much of a long text is used. */
export const nearlyFull = (text: string) => text.length > TEXT_MAX * 0.8;
/** A wholesale request needs at least 2 of each product (SpecialOrder::WHOLESALE_MIN_PER_PRODUCT). */
export const minPerProduct = (kind: RequestKind) => (kind === 'wholesale' ? 2 : 1);

let made = 0;
export const newLine = (kind: RequestKind, fields: Partial<RequestLine> = {}): RequestLine =>
  ({ key: `request-line-${made += 1}`, choice: '', product: null, quantity: String(minPerProduct(kind)), description: '', ...fields });
export const emptyForm = (kind: RequestKind): RequestForm =>
  ({ lines: [newLine(kind)], orgName: '', orgType: '', phone: '', city: '', date: '', budget: '', basis: 'total', customizations: [], notes: '', photo: null });

/** The sold-out products in the address: `?product=42` from a product's page, `?product=42,7&quantity=3,1` from the checkout. */
export function askedLines(query: URLSearchParams): RequestLine[] {
  const whole = (value = '') => (/^[1-9]\d*$/.test(value.trim()) ? value.trim() : null);
  const quantities = (query.get('quantity') ?? '').split(','), asked = new Map<number, string>();
  (query.get('product') ?? '').split(',').forEach((value, index) => { const id = Number(whole(value)); if (id && !asked.has(id)) asked.set(id, whole(quantities[index]) ?? '1'); });
  return [...asked].slice(0, MAX_LINES).map(([id, quantity]) => newLine('custom', { quantity, asked: { id, status: 'loading' } }));
}

/** Every product the shop shows, in the shop's own order, the sold-out ones too: those can still be made. */
export const requestProducts = () => api<{ data: { products?: Parameters<typeof toPiece>[0][] } }>('/customers/products').then(({ data }) => (data.products ?? []).filter((one) => one.id).map(toPiece).sort(newestFirst));

export const quantityTyped = (text: string) => toLatinDigits(text).replace(/\D/g, '').slice(0, 5);
/** What a field keeps of what was typed: a budget is an amount of 8 characters at most, and a phone has digits 0-9. */
export const fieldTyped = <F extends keyof RequestForm>(field: F, value: RequestForm[F]): RequestForm[F] => {
  if (typeof value !== 'string') return value;
  return (field === 'budget' ? amountTyped(value).slice(0, 8) : field === 'phone' ? toLatinDigits(value) : value) as RequestForm[F];
};
/** For a field that stands inside the form without being its last word: Enter must not send the step. */
export const enterStays = (event: KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault(); };
export const totalOf = (lines: RequestLine[]) => lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);

/** The earliest delivery the server accepts: tomorrow, by the customer's own calendar. */
export function earliestDelivery() {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
}

function checkLines(lines: RequestLine[], kind: RequestKind, troubles: Troubles) {
  for (const line of lines) {
    const quantity = Number(line.quantity);
    if (!line.choice) troubles[`${line.key}.product`] = 'lineChooseProduct';
    if (!quantity || quantity > MAX_QUANTITY) troubles[`${line.key}.quantity`] = 'quantityInvalid';
    else if (quantity < minPerProduct(kind)) troubles[`${line.key}.quantity`] = 'lineWholesaleMin';
    if (line.choice === 'other' && !line.description.trim()) troubles[`${line.key}.description`] = 'lineDescribeOther';
  }
}

/** The review. An organization says more, so it has one step more: no step asks for more than five things. */
export const lastStep = (kind: RequestKind | '') => (kind === 'wholesale' ? 4 : 3);
/** What is wrong on one step. Step 0 is the kind of request, step 1 its products, and the last one the review. */
export function checkStep(form: RequestForm, kind: RequestKind, step: number): Troubles {
  const troubles: Troubles = {}, budget = form.budget.trim();
  if (step === 1) checkLines(form.lines, kind, troubles);
  if (kind === 'wholesale' && step === 2) {
    for (const field of ['orgName', 'orgType', 'phone', 'city'] as const) if (!form[field].trim()) troubles[field] = 'required';
    if (!troubles.phone && (!/^\+?[\d\s()-]+$/.test(form.phone.trim()) || form.phone.replace(/\D/g, '').length < 7)) troubles.phone = 'phoneInvalid';
    if (form.date && form.date < earliestDelivery()) troubles.date = 'deliveryDatePast';
  }
  if (step !== lastStep(kind) - 1) return troubles;
  if (kind === 'wholesale') { if (form.customizations.includes('other') && !form.notes.trim()) troubles.notes = 'customizationOtherRequired'; }
  else if (!budget) troubles.budget = 'required';
  if (budget && !(Number(budget) > 0)) troubles.budget = 'budgetInvalid';
  if (form.photo && (!PHOTO_TYPES.includes(form.photo.type) || form.photo.size > PHOTO_MAX_BYTES)) troubles.photo = 'photoError';
  return troubles;
}
/** One sentence for the whole step. */
export const troubleOf = (troubles: Troubles) => {
  const found = Object.values(troubles);
  return !found.length ? null : found.some((one) => ['required', 'lineChooseProduct', 'lineDescribeOther'].includes(one)) ? 'fillRequired' as const : 'reviewFields' as const;
};

export type SentRequest = { id: number; type: RequestKind };
export async function sendRequest(form: RequestForm, kind: RequestKind): Promise<SentRequest> {
  const body = new FormData(), budget = form.budget.trim();
  body.append('type', kind);
  form.lines.forEach((line, index) => {
    const description = line.description.trim();
    if (line.product) body.append(`lines[${index}][product_id]`, String(line.product.id));
    body.append(`lines[${index}][quantity]`, String(Number(line.quantity)));
    if (description) body.append(`lines[${index}][description]`, description);
  });
  if (budget) body.append('budget', budget);
  if (kind === 'wholesale') {
    body.append('organization[name]', form.orgName.trim());
    body.append('organization[type]', form.orgType);
    body.append('contact[phone]', form.phone.trim());
    body.append('delivery[city]', form.city.trim());
    if (form.date) body.append('delivery[date]', form.date);
    if (budget) body.append('budget_basis', form.basis);
    form.customizations.forEach((one) => body.append('customizations[]', one));
    if (form.customizations.includes('other')) body.append('notes', form.notes.trim()); // the server keeps it only with "other"
  }
  if (form.photo) body.append('photo', form.photo, form.photo.name);
  const answer = await api<{ data: { special_order: SentRequest } }>('/customers/special-orders', { method: 'POST', form: body });
  return answer.data.special_order;
}
