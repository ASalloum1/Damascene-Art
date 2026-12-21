import { PolicyLink } from './PolicyLink.jsx';
import { cartCopy } from '../utils/cartCopy.js';
import styles from './OrderLimitHint.module.css';

export function CartLimitRefusal({ count, english }) {
  const message = cartCopy.byCode.cart_quantity_limit[english ? 'en' : 'ar'];
  if (!(count > 0)) return message;
  return (
    <>
      {message} {english ? 'Already in your cart: ' : 'الكمية الموجودة في سلتك: '}
      <bdi dir="ltr">{count}</bdi>.
    </>
  );
}

function ContactLink({ productId, onNavigate, children }) {
  return (
    <PolicyLink page="contact" params={{ productId }} className={styles.contact} onNavigate={onNavigate}>
      {children}
    </PolicyLink>
  );
}

export function StockRefusal({ code = 'insufficient_stock', productId, english, onNavigate, children }) {
  const reduce = !children && code === 'insufficient_stock';
  return (
    <>
      {children ?? cartCopy.byCode[code][english ? 'en' : 'ar']}{' '}
      {reduce && (english ? 'Reduce it or ' : 'خفّض الكمية أو ')}
      <ContactLink productId={productId} onNavigate={onNavigate}>
        {english ? (reduce ? 'contact us' : 'Contact us') : 'تواصل معنا'}
      </ContactLink>
    </>
  );
}

function PieceCount({ limit, english, question = false }) {
  if (english && limit === 1) return 'one piece';
  if (english && question) return <bdi dir="ltr">{limit}</bdi>;
  if (!english && limit === 1) return question ? 'قطعة' : 'قطعة واحدة';
  if (!english && limit === 2) return question ? 'قطعتين' : 'قطعتان';
  const unit = english ? 'pieces' : (limit <= 10 ? 'قطع' : 'قطعة');
  return <><bdi dir="ltr">{limit}</bdi> {unit}</>;
}

export function OrderLimitExceeded({ limit, english }) {
  return (
    <>
      {english ? 'The per-order limit for this product is ' : 'الحد الأقصى لهذا المنتج في الطلب الواحد هو '}
      <PieceCount limit={limit} english={english} />.
    </>
  );
}

export function OrderLimitHint({ limit, productId, english, onNavigate }) {
  return (
    <p className={styles.hint} role="status">
      {english ? 'Need more than ' : 'تحتاج أكثر من '}<PieceCount limit={limit} english={english} question />{english ? '? ' : '؟ '}
      <ContactLink productId={productId} onNavigate={onNavigate}>{english ? 'Contact us' : 'تواصل معنا'}</ContactLink>
    </p>
  );
}
