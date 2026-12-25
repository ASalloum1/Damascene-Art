import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import type { Line } from '../lib/session';
import { CART_CODES, SOLD_OUT } from './words';

// What a customer is told when a quantity or a product stops an order, on the cart, the product page and the checkout.

export const contactPlace = (product?: number | null) => (product ? `/contact?product=${product}` : '/contact');
const ContactLink = ({ product, children }: { product?: number | null; children: ReactNode }) => <Link to={contactPlace(product)}>{children}</Link>;

export function LimitHint({ product, limit }: { product: number; limit: number }) {
  const { t } = useLang();
  return <>{t('تحتاج أكثر من', 'Need more than')} <bdi>{limit}</bdi>{t('؟', '?')} <ContactLink product={product}>{t('تواصل معنا', 'Contact us')}</ContactLink></>;
}

export function LimitExceeded({ limit }: { limit: number }) {
  const { t } = useLang();
  return <>{t('الحد الأقصى لهذا المنتج في الطلب الواحد هو', 'The per-order limit for this product is')} <bdi>{limit}</bdi>.</>;
}

export function StockRefusal({ product, gone, children }: { product?: number | null; gone?: boolean; children?: ReactNode }) {
  const { t } = useLang();
  return (
    <>
      {children ?? t(...CART_CODES[gone ? 'sold_out' : 'insufficient_stock'])}{' '}{!gone && !children && t('خفّض الكمية أو ', 'Reduce it or ')}
      <ContactLink product={product}>{gone || children ? t('تواصل معنا', 'Contact us') : t('تواصل معنا', 'contact us')}</ContactLink>
    </>
  );
}

/** A sentence whose words in brackets are a link. */
function LinkedSentence({ text, to }: { text: string; to: string }) {
  const [before, label, after] = text.split(/[[\]]/);
  return <p>{before}<Link to={to}>{label}</Link>{after}</p>;
}

/** The sold-out products that the checkout refused: remove them, order them as a custom order in the cart's quantities, or ask for everything together. */
export function SoldOutRefusal({ products, lines }: { products: (number | null)[]; lines: Line[] }) {
  const { lang } = useLang();
  const words = SOLD_OUT[lang], { remove, order } = products.length === 1 ? words.one : words.several;
  // The store no longer makes a product it hid or deleted.
  const counts = countByProduct(lines.filter((line) => line.customer_visible && products.includes(line.product_id)));
  return (
    <>
      <p>{remove}</p>
      {counts.size > 0 && <LinkedSentence text={order} to={`/custom-order?product=${[...counts.keys()].join(',')}&quantity=${[...counts.values()].join(',')}`} />}
      <LinkedSentence text={words.together} to={contactPlace(products.length === 1 ? products[0] : null)} />
    </>
  );
}

/** The server keeps a row for each time a product was added; the limit is for the product. */
export function countByProduct(lines: Line[]) {
  const counts = new Map<number, number>();
  for (const line of lines) counts.set(line.product_id, (counts.get(line.product_id) ?? 0) + line.count);
  return counts;
}
