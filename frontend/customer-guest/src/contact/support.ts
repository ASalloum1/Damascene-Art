import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { errorText, type ErrorWords } from '../lib/answer';
import { api, shop } from '../lib/api';
import { dayOf, shortDay, timeOf } from '../lib/date';
import type { Lang } from '../lib/lang';
import { PHOTO_TYPES } from '../requests/lines';
import { pictureFile } from '../requests/scene';
import { CONTACT_COPY } from './words/contact';

// What the contact page and the server say to each other (CustomerSupportConversationController, ContactUsController).

/** The records a customer can write about. The staff can also start a conversation about a review. */
export type LinkedType = 'order' | 'return_request' | 'special_order';
export type LinkedRecord = { type: LinkedType | 'product_review' | 'store_rating'; id: number; reference: string; order_type?: 'custom' | 'wholesale' | 'restoration' };
export type Records = { orders: LinkedRecord[]; return_requests: LinkedRecord[]; special_orders: LinkedRecord[] };
export type Message = {
  id: number; conversation_id: number; sender_role: 'customer' | 'support_team'; body: string | null; created_at: string;
  /** Only the customer's session opens these addresses. */
  attachments: { id: number; url: string }[];
};
export type Conversation = {
  id: number; subject: string; status: 'open' | 'closed'; linked_record: LinkedRecord | null;
  last_message_at: string | null; last_message: Message | null; unread_count: number;
};
/** What the live connection brings for one conversation. */
export type Heard = { message?: Message; status?: Conversation['status'] };
export type List = { conversations: Conversation[]; total_unread_count: number };

const PLACE = '/customers/support-conversations';
const inside = <T>(answer: { data: T }) => answer.data;
export const support = {
  list: (signal?: AbortSignal) => api<{ data: List }>(PLACE, { signal }).then(inside),
  records: () => api<{ data: Records }>(`${PLACE}/linkables`).then(inside),
  thread: (id: number, signal: AbortSignal) => api<{ data: { conversation: Conversation; messages: Message[] } }>(`${PLACE}/${id}`, { signal }).then(inside),
  read: (id: number, last: number) => api<{ data: { total_unread_count: number } }>(`${PLACE}/${id}/read`, { method: 'POST', body: { last_read_message_id: last } }).then(inside),
  reply: (id: number, body: string, photo: File | null) => api<{ data: { conversation: Conversation; message: Message } }>(`${PLACE}/${id}/messages`, { method: 'POST', ...content({ body }, photo) }).then(inside),
  write: (fields: Record<string, string | number>, photo: File | null) => api<{ data: { conversation: Conversation } }>('/customers/contact-us', { method: 'POST', ...content(fields, photo) }).then(inside),
};

/** A photo needs a form; without one the words go as JSON. What is empty stays out. */
function content(fields: Record<string, string | number>, photo: File | null) {
  const said = Object.entries(fields).filter(([, value]) => value !== '');
  if (!photo) return { body: Object.fromEntries(said) };
  const form = new FormData();
  for (const [name, value] of said) form.append(name, String(value));
  form.append('image', photo);
  return { form };
}

/** A sentence in both languages, kept as it is, so that it follows a change of language. */
export type Said = [ar: string, en: string];
type Plain = { [Key in keyof typeof CONTACT_COPY.ar]: (typeof CONTACT_COPY.ar)[Key] extends string ? Key : never }[keyof typeof CONTACT_COPY.ar];
export const said = (key: Plain): Said => [CONTACT_COPY.ar[key], CONTACT_COPY.en[key]];
export const refusal = (error: unknown, words: ErrorWords): Said => [errorText(error, 'ar', words), errorText(error, 'en', words)];

/** The most characters that the server takes (StoreContactUsRequest, SupportConversationRules). */
export const SUBJECT_MAX = 255, MESSAGE_MAX = 5000, REPLY_MAX = 5000;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024; // the server's rule for `image`, max:5120
export const photoTrouble = (file: File | null): Said | undefined => {
  if (!file) return undefined;
  if (!PHOTO_TYPES.includes(file.type)) return said('imageType');
  return file.size > PHOTO_MAX_BYTES ? said('imageTooLarge') : undefined;
};

/** The first photo of the product a customer asks about. The product decides which picture it is, never the address. Null when it does not arrive: the photo is optional. */
export async function productPhoto(product: number, signal: AbortSignal): Promise<File | null> {
  try {
    const [address] = (await shop.piece(product)).images;
    if (!address || signal.aborted) return null;
    const file = await pictureFile(address, signal, 'product');
    return photoTrouble(file) ? null : file;
  } catch (error) {
    if (!signal.aborted) console.error('Contact.productPhoto: the photo of the product did not arrive', { product, error });
    return null;
  }
}

/** One of each message, the oldest first. */
export const together = (known: Message[], more: Message[]) => [...new Map([...known, ...more].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id);

/** What people wrote, with 0-9 for every digit. A number such as "#18" stays whole beside Arabic, where its sign would go to the other side. */
export const readable = (text: string) => toLatinDigits(text).replace(/#\d+/g, '\u2066$&\u2069');

const RECORD: Record<LinkedRecord['type'], Said> = {
  order: ['طلب', 'Order'], return_request: ['طلب إرجاع', 'Return'], special_order: ['طلب مخصص', 'Custom order'],
  product_review: ['تقييمك للمنتج', 'Your review of'], store_rating: ['تقييمك لخدمة المتجر', 'Your rating of our service'],
};
const REQUEST: Record<NonNullable<LinkedRecord['order_type']>, Said> = { custom: RECORD.special_order, wholesale: ['طلب جملة', 'Wholesale request'], restoration: ['طلب ترميم', 'Repair request'] };
export const recordName = ({ type, order_type }: LinkedRecord): Said => (type === 'special_order' && order_type && REQUEST[order_type]) || (RECORD[type] ?? RECORD.special_order);

/** «طلب #18». A rating of the shop has no number that a customer would know. */
export const aboutText = (record: LinkedRecord, lang: Lang) => {
  const name = recordName(record)[lang === 'ar' ? 0 : 1];
  if (record.type === 'store_rating' || !record.reference) return name;
  const reference = toLatinDigits(record.reference);
  return `${name} ${record.type === 'product_review' ? '\u2068' : '\u2066'}${reference}\u2069`;
};

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();
/** The time today, the day this year, and the whole date before that. */
export function stampOf(at: string | null, lang: Lang) {
  const day = dayOf(at, lang), now = daysAgo(0);
  if (day === dayOf(now, lang)) return timeOf(at, lang);
  return at?.slice(0, 4) === now.slice(0, 4) ? shortDay(at, lang) : day;
}
/** The day that a group of messages stands under. */
export function groupDay(at: string, lang: Lang) {
  const day = dayOf(at, lang);
  if (day === dayOf(daysAgo(0), lang)) return lang === 'ar' ? 'اليوم' : 'Today';
  return day === dayOf(daysAgo(1), lang) ? (lang === 'ar' ? 'أمس' : 'Yesterday') : day;
}
