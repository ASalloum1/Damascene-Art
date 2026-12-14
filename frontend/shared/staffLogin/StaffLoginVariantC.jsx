// Variant C (#276): Focused utility sheet beneath a full-width dark navy staff bar.
// Single-column Operate-mode surface with compact inline role strip and structured footer.
import { Building2, Gem, Globe, Lock, Store } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { STAFF_LOGIN_COPY } from './staffLoginCopy.js';
import {
  CompactPreferenceSelects,
  StaffCredentialsForm,
  StaffStatePanel,
} from './StaffLoginPrimitives.jsx';
import { useStaffLogin } from './useStaffLogin.js';
import './staffLoginSurface.css';
import styles from './StaffLoginVariantC.module.css';

const ROLE_ICONS = [Building2, Store, Globe];

export default function StaffLoginVariantC({ standaloneRole }) {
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
      <div className={styles.topBar}>
        <div className={styles.topBarInner}>
          <div className={styles.brandGroup}>
            <Gem size={20} strokeWidth={1.75} className={styles.brandMark} aria-hidden="true" />
            <span className={styles.brandName}>{copy.brand}</span>
            <span className={styles.brandDivider} aria-hidden="true" />
            <span className={styles.portalLabel}>{copy.portalName}</span>
          </div>
          <CompactPreferenceSelects onNavy />
        </div>
      </div>

      <div className={styles.canvas}>
        <section className={styles.sheet} aria-label={copy.title}>
          {showState ? (
            <div className={styles.sheetBody}>
              <StaffStatePanel login={login} lang={lang} />
            </div>
          ) : (
            <>
              <header className={styles.sheetHeader}>
                <h1 className={styles.heading}>{copy.title}</h1>
                <p className={styles.subtitle}>{copy.subtitle}</p>
                <ul className={styles.roleStrip} aria-label={copy.rolesLabel}>
                  {copy.rolesShort.map((label, index) => {
                    const Icon = ROLE_ICONS[index];
                    return (
                      <li key={label} className={styles.roleChip}>
                        <Icon size={13} aria-hidden="true" className={styles.roleChipIcon} />
                        <span>{label}</span>
                      </li>
                    );
                  })}
                </ul>
              </header>

              <div className={styles.sheetBody}>
                <StaffCredentialsForm login={login} lang={lang} rememberStyle="badge" />
              </div>

              <footer className={styles.sheetFooter}>
                <span className={styles.sessionMeta}>
                  <Lock size={14} aria-hidden="true" className={styles.sessionIcon} />
                  <span>{copy.sessionShort}</span>
                </span>
                <a className={styles.customerLink} href="/login">
                  {copy.customerLink}
                </a>
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
