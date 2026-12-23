import { AlertTriangle } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import styles from './LoadFailure.module.css';

/**
 * What a page shows in the middle of the place where its content would be when it could not load
 * (ADR 0034). While it shows, the page draws no "nothing here" text and no zeros for the same content.
 *
 * @param {string} title — what could not load, e.g. "تعذّر تحميل الطلبات"
 * @param {React.ReactNode} [cause] — one line from the app's describeApiError, never the server's text
 * @param {function} [onRetry] — leave it out when trying again cannot help
 * @param {boolean} [retrying] — the request is running again
 * @param {boolean} [inPanel] — inside a page's own panel or dialog: no surface of its own
 * @param {boolean} [compact] — less height: in a dialog, a side column or a small part of a page,
 *   or above content that stays on the page
 */
export default function LoadFailure({ title, cause, onRetry, retrying = false, inPanel = false, compact = false }) {
  const { preferences: { language } } = useAuthPreferences();
  const english = language === 'en';
  const className = [styles.failure, inPanel ? '' : styles.card, compact ? styles.compact : ''].filter(Boolean).join(' ');
  return (
    <div className={className} role="alert" lang={language} dir={english ? 'ltr' : 'rtl'}>
      <AlertTriangle className={styles.glyph} strokeWidth={1.2} aria-hidden="true" />
      <p className={styles.title}>{title}</p>
      <p className={styles.cause}>
        {cause ?? (english ? 'Check your connection, then try again.' : 'تحقّق من الاتصال ثم أعد المحاولة.')}
      </p>
      {onRetry ? (
        <button
          type="button"
          className={styles.retry}
          aria-disabled={retrying || undefined}
          aria-busy={retrying}
          onClick={retrying ? undefined : onRetry}
        >
          {english ? 'Try again' : 'إعادة المحاولة'}
        </button>
      ) : null}
    </div>
  );
}
