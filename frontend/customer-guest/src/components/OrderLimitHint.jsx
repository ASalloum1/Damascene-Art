import { buildStorefrontUrl } from '../router/storefrontRoutes.js';
import { cartCopy } from '../utils/cartCopy.js';
import styles from './OrderLimitHint.module.css';

function ContactLink({ english }) {
  return <a className={styles.contact} href={buildStorefrontUrl('contact')}>{english ? 'Contact us' : 'تواصل معنا'}</a>;
}

export function StockRefusal({ code = 'insufficient_stock', english, children }) {
  return (
    <>
      {children ?? cartCopy.byCode[code][english ? 'en' : 'ar']}{' '}
      <ContactLink english={english} />
    </>
  );
}

function PieceCount({ limit, english, question = false }) {
  if (!english && limit === 1) return question ? 'قطعة' : 'قطعة واحدة';
  if (!english && limit === 2) return question ? 'قطعتين' : 'قطعتان';
  const unit = english ? (limit === 1 ? 'piece' : 'pieces') : (limit <= 10 ? 'قطع' : 'قطعة');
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

export function OrderLimitHint({ limit, english }) {
  return (
    <p className={styles.hint} role="status">
      {english ? 'Need more than ' : 'تحتاج أكثر من '}<PieceCount limit={limit} english={english} question />{english ? '? ' : '؟ '}
      <a href={buildStorefrontUrl('custom', { type: 'wholesale' })}>{english ? 'Send a wholesale request' : 'أرسل طلب جملة'}</a>
      {english ? ' or ' : ' أو '}
      <ContactLink english={english} />
    </p>
  );
}
