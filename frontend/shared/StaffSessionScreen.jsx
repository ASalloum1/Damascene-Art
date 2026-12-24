import { useEffect, useRef } from 'react';
import { Loader2, RotateCw, ServerCrash } from 'lucide-react';
import { AuthPreferenceControls } from './AuthPreferences.jsx';
import { useAuthPreferences } from './authPreferencesContext.js';
import styles from './StaffSessionScreen.module.css';

/**
 * Full-page state of the staff apps while the session is confirmed, or when it cannot be.
 *
 * @param {'checking'|'unreachable'} state
 * @param {React.ComponentType} Button — the app's Button
 * @param {React.ElementType} [as='main'] — the page's main element
 * @param {string} [message] — replaces the state's own line
 * @param {function} [onRetry]
 */
export default function StaffSessionScreen({ state, Button, as: Main = 'main', message, onRetry }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const retryButton = useRef(null);
  useEffect(() => {
    if (state !== 'unreachable') return undefined;
    // After a return from the back-forward cache, #root shows only later in this task.
    const frame = requestAnimationFrame(() => retryButton.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [state]);
  const page = {
    className: `${styles.page} auth-theme-surface`,
    lang: preferences.language,
    dir: english ? 'ltr' : 'rtl',
    'data-auth-theme': preferences.theme,
  };

  if (state === 'unreachable') {
    return (
      <Main {...page}>
        <div className={`${styles.status} ${styles.card} auth-theme-card`} role="alert">
          <AuthPreferenceControls />
          <ServerCrash size={40} strokeWidth={1.6} aria-hidden="true" />
          <p className={`${styles.title} auth-theme-title`}>
            {message ?? (english ? 'Could not connect to the server' : 'تعذّر الاتصال بالخادم')}
          </p>
          <p>{english ? 'Check your connection, then try again.' : 'تحقّق من الاتصال ثم أعد المحاولة.'}</p>
          <Button variant="outline" icon={RotateCw} onClick={onRetry} ref={retryButton}>
            {english ? 'Try again' : 'إعادة المحاولة'}
          </Button>
        </div>
      </Main>
    );
  }

  return (
    <Main {...page}>
      <div className={`${styles.status} auth-theme-card`} role="status">
        <AuthPreferenceControls />
        <Loader2 size={32} strokeWidth={1.8} className={styles.spinner} aria-hidden="true" />
        <p>{message ?? (english ? 'Checking your session' : 'جارٍ التحقق من الجلسة')}</p>
      </div>
    </Main>
  );
}
