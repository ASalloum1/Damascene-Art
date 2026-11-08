import { Loader2, ServerCrash, RotateCw } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import { apiBaseUrl } from '../config/index.js';
import styles from './LoginPage.module.css';

/**
 * Full-page state while the stored session is being confirmed, or when the
 * backend cannot be reached to confirm it.
 *
 * @param {'checking'|'unreachable'} state
 * @param {function} [onRetry]
 */
export default function SessionScreen({ state, onRetry }) {
  if (state === 'unreachable') {
    return (
      <main className={styles.page}>
        <div className={`${styles.card} ${styles.status}`} role="alert">
          <ServerCrash size={40} strokeWidth={1.6} aria-hidden="true" />
          <p className={styles.statusTitle}>تعذّر الاتصال بالخادم</p>
          <p>تأكد من أن الخادم يعمل على العنوان التالي ثم أعد المحاولة</p>
          <code dir="ltr">{apiBaseUrl}</code>
          <Button variant="outline" icon={RotateCw} onClick={onRetry}>
            إعادة المحاولة
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.status} role="status">
        <Loader2 size={32} strokeWidth={1.8} className={styles.spinner} aria-hidden="true" />
        <p>جارٍ التحقق من الجلسة</p>
      </div>
    </main>
  );
}
