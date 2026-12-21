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

export function OrderLimitExceeded({ limit, english }) {
  return (
    <>
      {english ? 'The per-order limit for this product is ' : 'الحد الأقصى لهذا المنتج في الطلب الواحد هو '}
      <bdi dir="ltr">{limit}</bdi>{english ? ' pieces.' : ' قطع.'}
    </>
  );
}

export function OrderLimitHint({ limit, english }) {
  return (
    <p className={styles.hint} role="status">
      {english ? 'Need more than ' : 'تحتاج أكثر من '}<bdi dir="ltr">{limit}</bdi>{english ? ' pieces? ' : ' قطع؟ '}
      <a href={buildStorefrontUrl('custom', { type: 'wholesale' })}>{english ? 'Send a wholesale request' : 'أرسل طلب جملة'}</a>
      {english ? ' or ' : ' أو '}
      <ContactLink english={english} />
    </p>
  );
}
