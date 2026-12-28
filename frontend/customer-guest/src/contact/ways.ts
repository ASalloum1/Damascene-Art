import { STORE_CONTACT } from '../lib/contact';
import type { Lang } from '../lib/lang';
import { CONTACT_COPY } from './words/contact';

/**
 * The other ways to reach the store. `text` is what is read and typed, left to right in Arabic too. WhatsApp opens beside
 * this page (`target="_blank"`), which may hold a message that is not sent yet.
 */
export function waysToReach(lang: Lang) {
  const { ways } = CONTACT_COPY[lang], { email, phone, whatsapp } = STORE_CONTACT;
  return {
    whatsapp: { name: ways.whatsapp, ...whatsapp, opensBeside: true }, phone: { name: ways.phone, ...phone }, email: { name: ways.email, ...email },
    /** Pages of this site. */
    addresses: { name: ways.addresses, to: '/branches' }, hours: { name: ways.hours, to: '/branches' },
  };
}
