// The staff sign-in (#276, new look #404). It brings its own colours, sizes and font: the storefront serves it.
import { useEffect } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import '../fonts/plexArabic.js';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { StoreName } from '../StoreBrand.jsx';
import StaffLogo from '../staffShell/StaffLogo.jsx';
import { useStaffDark } from '../useStaffDark.js';
import { InlayPattern } from './InlayPattern.jsx';
import { STAFF_LOGIN_COPY } from './staffLoginCopy.js';
import {
  CompactPreferenceSelects,
  StaffCredentialsForm,
  StaffStatePanel,
} from './StaffLoginPrimitives.jsx';
import { useStaffLogin } from './useStaffLogin.js';
import './staffLoginSurface.css';
import styles from './StaffLoginPage.module.css';

function resolveStoreHref(standaloneRole) {
  if (!standaloneRole) return '/';
  const customerPort = import.meta.env.VITE_STANDALONE_CUSTOMER_PORT;
  if (!/^\d+$/.test(customerPort) || Number(customerPort) < 1 || Number(customerPort) > 65535) return null;
  if (typeof window === 'undefined') return null;
  const url = new URL('/', window.location.origin);
  url.port = String(customerPort);
  return url.toString();
}

function BackToStoreLink({ href, lang, label }) {
  if (!href) return null;
  const ArrowIcon = lang === 'en' ? ArrowLeft : ArrowRight;
  return (
    <a className={styles.storeLink} href={href}>
      <ArrowIcon size={15} aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
}

export default function StaffLoginPage({ standaloneRole, notify }) {
  const { preferences } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const copy = STAFF_LOGIN_COPY[lang];
  const login = useStaffLogin({ standaloneRole, notify, lang });
  const dark = useStaffDark(preferences.theme);
  const showState = login.checking || login.unavailable || Boolean(login.destinationUnavailable);
  const storeHref = resolveStoreHref(standaloneRole);
  const customerLoginHref = storeHref ? `${storeHref}login` : '/login';

  // Standalone toasts read the document theme before the dashboard shell mounts.
  useEffect(() => {
    if (standaloneRole) document.body.dataset.authTheme = preferences.theme;
  }, [standaloneRole, preferences.theme]);

  return (
    <div
      className={`staff-login-surface ${styles.surface}`}
      lang={lang}
      dir={dir}
      data-auth-theme={preferences.theme}
      data-mode={dark ? 'dark' : 'light'}
    >
      <div className={styles.frame}>
        <aside className={styles.panel}>
          <div className={styles.panelUtility}>
            <BackToStoreLink href={storeHref} lang={lang} label={copy.backToStore} />
            <CompactPreferenceSelects />
          </div>
          <p className={styles.brand}>
            <StaffLogo size={84} className={styles.logo} />
            <StoreName />
          </p>
          <InlayPattern className={styles.pattern} scale={0.6} />
        </aside>

        <section className={styles.formSide} aria-label={copy.title}>
          <div className={styles.formColumn}>
            {showState ? (
              <StaffStatePanel login={login} lang={lang} />
            ) : (
              <>
                <header className={styles.header}>
                  <h1 className={styles.heading}>{copy.title}</h1>
                  <p className={styles.subtitle}>{login.returns ? copy.returnLine : copy.subtitle}</p>
                </header>
                <StaffCredentialsForm login={login} lang={lang} customerLoginHref={customerLoginHref} />
                <p className={styles.footerNote}>
                  {copy.customerLine}{' '}
                  <a className={styles.footerLink} href={customerLoginHref}>
                    {copy.customerLink}
                  </a>
                </p>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
