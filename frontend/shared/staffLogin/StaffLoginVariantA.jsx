// Variant A (#276): Split brand panel adapted from approved Customer Login B (#250).
import { Building2, Gem, Globe, Store } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { InlayPattern } from './InlayPattern.jsx';
import { STAFF_LOGIN_COPY } from './staffLoginCopy.js';
import {
  CompactPreferenceSelects,
  StaffCredentialsForm,
  StaffStatePanel,
} from './StaffLoginPrimitives.jsx';
import { useStaffLogin } from './useStaffLogin.js';
import './staffLoginSurface.css';
import styles from './StaffLoginVariantA.module.css';

const ROLE_ICONS = {
  admin: Building2,
  branch: Store,
  online: Globe,
};

export default function StaffLoginVariantA({ standaloneRole }) {
  const { preferences } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const copy = STAFF_LOGIN_COPY[lang];
  const login = useStaffLogin({ standaloneRole });
  const showState = login.checking || login.unavailable || Boolean(login.destinationUnavailable);

  return (
    <div
      className={`staff-login-surface ${styles.surface}`}
      lang={lang}
      dir={dir}
      data-auth-theme={preferences.theme}
    >
      <div className={styles.frame}>
        <aside className={styles.panel}>
          <InlayPattern className={styles.pattern} />
          <div className={styles.panelBody}>
            <Gem size={32} strokeWidth={1.5} className={styles.mark} aria-hidden="true" />
            <p className={styles.brand}>{copy.brand}</p>
            <p className={styles.line}>{copy.brandLine}</p>
            <ul className={styles.roles} aria-label={copy.rolesLabel}>
              {copy.roles.map((role) => {
                const Icon = ROLE_ICONS[role.id];
                return (
                  <li key={role.id} className={styles.roleItem}>
                    <Icon size={17} aria-hidden="true" className={styles.roleIcon} />
                    <span>
                      <span className={styles.roleTitle}>{role.title}</span>
                      <span className={styles.roleDetail}>{role.detail}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        <section className={styles.formSide} aria-label={copy.title}>
          <div className={styles.topBar}>
            <CompactPreferenceSelects />
          </div>

          <div className={styles.formColumn}>
            {showState ? (
              <StaffStatePanel login={login} lang={lang} />
            ) : (
              <>
                <header className={styles.header}>
                  <h1 className={styles.heading}>{copy.title}</h1>
                  <p className={styles.subtitle}>{copy.subtitle}</p>
                </header>
                <StaffCredentialsForm login={login} lang={lang} rememberStyle="hint" />
                <p className={styles.footerNote}>
                  {copy.customerLine}{' '}
                  <a className={styles.footerLink} href="/login">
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
