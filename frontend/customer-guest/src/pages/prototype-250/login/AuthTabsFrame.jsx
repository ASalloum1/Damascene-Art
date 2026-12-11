// Variant C frame of the #250 sign-in and register screens: no card, one narrow column
// on the page with a two-segment switch between signing in and creating an account.
import { AuthPreferenceControls } from '../../../../../shared/AuthPreferences.jsx';
import { rememberVariant } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from './authCopy.js';
import '../accountSurface.css';
import styles from './AuthTabsFrame.module.css';

const TABS = ['login', 'register'];

export function AuthTabsFrame({ active, onNavigate, busy = false, wide = false, children }) {
  const { lang, dir, theme } = useAccountLanguage();
  const copy = AUTH_COPY[lang].tabs;

  const open = (page) => {
    if (page === active || busy) return;
    rememberVariant(page, 'C');
    onNavigate?.(page);
  };

  return (
    <div className={`account-surface ${styles.surface}`} lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={wide ? `${styles.column} ${styles.wide}` : styles.column}>
        <nav className={styles.tabs} aria-label={copy.label}>
          {TABS.map((page) => (
            <button
              key={page}
              type="button"
              className={styles.tab}
              aria-current={page === active ? 'page' : undefined}
              onClick={() => open(page)}
              disabled={busy && page !== active}
            >
              {copy[page]}
            </button>
          ))}
        </nav>
        {children}
        <div className={styles.preferences}>
          <AuthPreferenceControls />
        </div>
      </div>
    </div>
  );
}
