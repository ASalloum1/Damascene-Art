import { CUSTOMIZATIONS, ORGANIZATION_TYPES } from '@shared/specialRequests/wholesaleFields.js';
import { nameOf, type Lang } from '../lib/lang';
import { calendarDay } from '../lib/date';
import type { Asked } from '../picture/types';
import { PICTURE } from '../picture/words';
import { minPerProduct, type RequestForm, type RequestKind, type RequestLine, type RequestTrouble } from './lines';
import { REQUEST_COPY } from './words/request';

type Option = { value: string; ar: string; en: string };
/** What an organization can be, and what can be asked for its products. `value` goes to the server. */
export const organizationTypes: Option[] = ORGANIZATION_TYPES, customizations: Option[] = CUSTOMIZATIONS;

const labelIn = (options: Option[], value: string, lang: Lang) => options.find((one) => one.value === value)?.[lang] ?? value;
export const organizationName = (value: string, lang: Lang) => labelIn(organizationTypes, value, lang);
export const customizationName = (value: string, lang: Lang) => labelIn(customizations, value, lang);
export const kindName = (kind: RequestKind, lang: Lang) => REQUEST_COPY[lang][kind === 'wholesale' ? 'wholesaleName' : 'customName'];
/** The name of a product in a request: "Other" when it is described and not chosen. */
export const productNameOf = (line: Pick<RequestLine, 'product'>, lang: Lang) => (line.product ? nameOf(line.product, lang) : REQUEST_COPY[lang].otherProduct);
/** A wish from the assistant as the customer would have written it: the name on the product goes to the shop as text, with how it is written. */
export function wishInWords({ wish, text, hand, craft }: Asked, lang: Lang) {
  const words = REQUEST_COPY[lang], says = PICTURE[lang], name = text && `${words.wishName}: ${lang === 'ar' ? `«${text}»` : `“${text}”`}`;
  return [wish, name, name && hand && `${words.wishHand}: ${says[hand]}`, name && craft && `${words.wishCraft}: ${says[craft]}`].filter(Boolean).join('\n');
}
/** What is wrong with a field, in words. */
export const troubleText = (trouble: RequestTrouble | undefined, kind: RequestKind, lang: Lang) =>
  trouble && (trouble === 'lineWholesaleMin' ? REQUEST_COPY[lang].lineWholesaleMin(minPerProduct(kind)) : REQUEST_COPY[lang][trouble]);

/** One thing the customer said, to check before sending. Without a `text` and an `amount` it was not given. `text` after an amount says what the amount is for. */
export type Said = { field: 'budget' | 'photo' | 'orgName' | 'orgType' | 'phone' | 'city' | 'date' | 'customizations' | 'notes'; label: string; amount?: number; text?: string };
/** Everything the customer said besides the products. */
export function saidIn(form: RequestForm, kind: RequestKind, lang: Lang): Said[] {
  const words = REQUEST_COPY[lang], budget = words.budget.replace(' ($)', ''), photo: Said = { field: 'photo', label: words.photoLabel, text: form.photo?.name };
  if (kind === 'custom') return [{ field: 'budget', label: budget, amount: Number(form.budget) }, photo];
  return [
    { field: 'orgName', label: words.orgName, text: form.orgName },
    { field: 'orgType', label: words.orgType, text: organizationName(form.orgType, lang) },
    { field: 'phone', label: words.phone, text: form.phone },
    { field: 'city', label: words.deliveryCity, text: form.city },
    { field: 'date', label: words.deliveryDate, text: form.date ? calendarDay(form.date, lang) : undefined },
    { field: 'budget', label: budget, ...(form.budget && { amount: Number(form.budget), text: form.basis === 'unit' ? words.afterUnit : words.afterTotal }) },
    { field: 'customizations', label: words.customizations, text: form.customizations.map((one) => customizationName(one, lang)).join(lang === 'ar' ? '، ' : ', ') || words.none },
    ...(form.customizations.includes('other') ? [{ field: 'notes', label: words.customizationOtherNote, text: form.notes } as const] : []),
    photo,
  ];
}
