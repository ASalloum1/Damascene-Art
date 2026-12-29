import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { errorText } from '../lib/answer';
import { ApiError } from '../lib/api';
import { useLang } from '../lib/lang';
import { contactPlace, limitHint, type LinkedText } from './checkoutFacts';
import { LIMIT } from './checkoutWords';
import type { Adding } from './useAddToCart';
import { CART_CODES, CART_ERRORS } from './words';

// What a customer is told when a quantity or a product stops an order, on the cart, the product page and the checkout.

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

/** What a press on "add to cart" came to. `children`: what stands there otherwise. */
export function CartAnswer({ product, of: { step, refusal }, children }: { product: number; of: Pick<Adding, 'step' | 'refusal'>; children?: ReactNode }) {
  const { t, lang } = useLang(), { code, body } = refusal instanceof ApiError ? refusal : { code: null, body: {} };
  if (code === 'cart_quantity_limit') return <>{t(`أقصى كمية في الطلب الواحد ${body.max_quantity}، وفي سلتك منه ${body.cart_count}.`, `The most in one order is ${body.max_quantity}, and your cart has ${body.cart_count}.`)} <ContactLink product={product}>{t('تواصل معنا', 'Contact us')}</ContactLink></>;
  if (code === 'insufficient_stock') return <StockRefusal product={product} />;
  if (refusal) return errorText(refusal, lang, CART_ERRORS.add);
  return step === 'added' ? <>{t('صار في سلتك.', 'It is in your cart.')} <Link to="/cart">{t('افتح السلة', 'Open the cart')}</Link></> : children;
}
