import { buildStorefrontUrl } from '../router/storefrontRoutes.js';
import styles from './OrderLimitHint.module.css';

export function OrderLimitHint({ limit, english }) {
  return (
    <p className={styles.hint} role="status">
      {english ? 'Need more than ' : 'تحتاج أكثر من '}<bdi dir="ltr">{limit}</bdi>{english ? ' pieces? ' : ' قطع؟ '}
      <a href={buildStorefrontUrl('custom', { type: 'wholesale' })}>{english ? 'Send a wholesale request' : 'أرسل طلب جملة'}</a>
      {english ? ' or ' : ' أو '}
      <a href={buildStorefrontUrl('contact')}>{english ? 'Contact us' : 'تواصل معنا'}</a>
    </p>
  );
}
