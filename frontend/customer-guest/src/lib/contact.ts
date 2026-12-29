/**
 * The store's email, phone, WhatsApp and Instagram, and the only place that has them. The site reads them here. So does the
 * assistant, without knowing them: it writes `{phone}` and its window puts the line of that name there. After a change the site
 * is built again, and nothing else is restarted.
 */
export const STORE_CONTACT = {
  email: { text: 'info.damasceneart@gmail.com', href: 'mailto:info.damasceneart@gmail.com' },
  phone: { text: '+963 11 224 2521', href: 'tel:+963112242521' },
  whatsapp: { text: '+963 937 257 257', href: 'https://wa.me/963937257257' },
  instagram: { text: '@damasceneart', href: 'https://www.instagram.com/damasceneart' },
};
export type ContactLine = keyof typeof STORE_CONTACT;
