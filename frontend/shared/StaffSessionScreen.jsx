import { useEffect, useRef } from 'react';
import { LoaderCircle, RotateCw } from 'lucide-react';
import { AuthPreferenceControls } from './AuthPreferences.jsx';
import { useAuthPreferences } from './authPreferencesContext.js';
import StaffLogo from './staffShell/StaffLogo.jsx';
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
  const unreachable = state === 'unreachable';

  return (
    <Main
      className={styles.page}
      lang={preferences.language}
      dir={english ? 'ltr' : 'rtl'}
      data-auth-theme={preferences.theme}
      data-waiting={unreachable ? undefined : ''}
    >
      <div className={styles.preferences}><AuthPreferenceControls /></div>
      <div className={styles.status} role={unreachable ? 'alert' : 'status'}>
        <span className={styles.mark}><StaffLogo size={40} /></span>
        {unreachable ? (
          <>
            <p className={styles.title}>{message ?? (english ? 'Could not connect to the server' : 'تعذّر الاتصال بالخادم')}</p>
            <p>{english ? 'Check your connection, then try again.' : 'تحقّق من الاتصال ثم أعد المحاولة.'}</p>
            <Button icon={RotateCw} onClick={onRetry} ref={retryButton}>
              {english ? 'Try again' : 'إعادة المحاولة'}
            </Button>
          </>
        ) : (
          <p className={styles.waiting}>
            <LoaderCircle size={18} className={styles.spinner} aria-hidden="true" />
            {message ?? (english ? 'Checking your session' : 'جارٍ التحقق من الجلسة')}
          </p>
        )}
      </div>
    </Main>
  );
}
