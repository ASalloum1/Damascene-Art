import { Loader2, ServerCrash, RotateCw } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import { apiBaseUrl } from '../config/index.js';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './LoginPage.module.css';

/**
 * Full-page state while the stored session is being confirmed, or when the
 * backend cannot be reached to confirm it.
 *
 * @param {'checking'|'unreachable'} state
 * @param {function} [onRetry]
 */
export default function SessionScreen({ state, onRetry }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const direction = english ? 'ltr' : 'rtl';

  if (state === 'unreachable') {
    return (
      <main className={`${styles.page} auth-theme-surface`} lang={preferences.language} dir={direction} data-auth-theme={preferences.theme}>
        <div className={`${styles.card} ${styles.status} auth-theme-card`} role="alert">
          <AuthPreferenceControls />
          <ServerCrash size={40} strokeWidth={1.6} aria-hidden="true" />
          <p className={`${styles.statusTitle} auth-theme-title`}>{english ? 'Could not connect to the server' : 'تعذّر الاتصال بالخادم'}</p>
          <p>{english ? 'Check that the server is running at this address, then try again.' : 'تأكد من أن الخادم يعمل على العنوان التالي ثم أعد المحاولة'}</p>
          <code><bdi dir="ltr">{apiBaseUrl}</bdi></code>
          <Button variant="outline" icon={RotateCw} onClick={onRetry}>
            {english ? 'Try again' : 'إعادة المحاولة'}
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className={`${styles.page} auth-theme-surface`} lang={preferences.language} dir={direction} data-auth-theme={preferences.theme}>
      <div className={`${styles.status} auth-theme-card`} role="status">
        <AuthPreferenceControls />
        <Loader2 size={32} strokeWidth={1.8} className={styles.spinner} aria-hidden="true" />
        <p>{english ? 'Checking your session' : 'جارٍ التحقق من الجلسة'}</p>
      </div>
    </main>
  );
}
