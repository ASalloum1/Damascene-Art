import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { contactPlace, countByProduct, limitHint, type LinkedText } from './checkoutFacts';
import { LIMIT } from './checkoutWords';
import { CART_CODES } from './words';

// What a customer is told when a quantity or a product stops an order, on the cart, the product page and the checkout.

export { contactPlace, countByProduct };
const ContactLink = ({ product, children }: { product?: number | null; children: ReactNode }) => <Link to={contactPlace(product)}>{children}</Link>;

/** A sentence with one link in it, or with none. */
export const Linked = ({ of }: { of: LinkedText | string }) => (typeof of === 'string' ? of : <>{of.before}<Link to={of.link.to}>{of.link.text}</Link>{of.after}</>);
export const LimitHint = ({ product, limit }: { product: number; limit: number }) => <Linked of={limitHint(product, limit, useLang().lang)} />;
export const LimitExceeded = ({ limit }: { limit: number }) => LIMIT[useLang().lang].over(limit);

export function StockRefusal({ product, gone, children }: { product?: number | null; gone?: boolean; children?: ReactNode }) {
  const { t } = useLang();
  return (
    <>
      {children ?? t(...CART_CODES[gone ? 'sold_out' : 'insufficient_stock'])}{' '}{!gone && !children && t('خفّض الكمية أو ', 'Reduce it or ')}
      <ContactLink product={product}>{gone || children ? t('تواصل معنا', 'Contact us') : t('تواصل معنا', 'contact us')}</ContactLink>
    </>
  );
}
