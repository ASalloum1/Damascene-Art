import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { PLACED } from './checkoutWords';
import { orderFacts } from './orderFacts';
import type { Order } from './orders';
import { SHIPPING } from './words';

/**
 * The order that the checkout has just placed, or null when the page is opened in another way. It stays with this entry of
 * the browser's history, so a reload shows it again, but never to another customer. Sets the browser's title.
 */
export function usePlacedOrder() {
  const { lang } = useLang();
  const { user } = useSession();
  useTitle(PLACED[lang].title);
  const order = (useLocation().state as { order?: Order & { customer?: { id?: number } | null } } | null)?.order;
  if (!order || (order.customer?.id ?? user?.id) !== user?.id) return null;
  const facts = orderFacts(order, lang), email = order.customer?.email;
  return {
    ...facts,
    /** Names where the invoice goes. It leaves after the order is saved, so the page never says that it arrived (#381). */
    invoice: email ? PLACED[lang].invoice(email) : null,
    /** How the shipping is paid. Null outside Syria, where `payment` says that the store will be in touch. */
    shipping: facts.abroad ? null : SHIPPING[lang].payment,
    /** The address of the order on this site. */
    to: `/orders/${order.id}`,
  };
}
