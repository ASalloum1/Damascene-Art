// Variant B (#276): Frameless full-bleed architectural split.
// Form leads on the Start side over the pure page ground; deep navy pillar anchors the End side.
import { Gem, ShieldCheck } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { InlayPattern } from './InlayPattern.jsx';
import { STAFF_LOGIN_COPY } from './staffLoginCopy.js';
import {
  SegmentedPreferenceControls,
  StaffCredentialsForm,
  StaffStatePanel,
} from './StaffLoginPrimitives.jsx';
import { useStaffLogin } from './useStaffLogin.js';
import './staffLoginSurface.css';
import styles from './StaffLoginVariantB.module.css';

export default function StaffLoginVariantB({ standaloneRole }) {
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
      <section className={styles.formColumnSide} aria-label={copy.title}>
        <div className={styles.utilityRail}>
          <span className={styles.railBrand}>
            <Gem size={20} strokeWidth={1.75} className={styles.railBrandMark} aria-hidden="true" />
            <span>{copy.brand}</span>
          </span>
          <SegmentedPreferenceControls />
        </div>

        <div className={styles.formStage}>
          {showState ? (
            <StaffStatePanel login={login} lang={lang} />
          ) : (
            <>
              <header className={styles.header}>
                <h1 className={styles.heading}>{copy.title}</h1>
                <p className={styles.subtitle}>{copy.subtitle}</p>
              </header>
              <StaffCredentialsForm login={login} lang={lang} rememberStyle="hint" />
            </>
          )}
        </div>

        <footer className={styles.formFooter}>
          <span className={styles.sessionBadge}>
            <ShieldCheck size={15} aria-hidden="true" className={styles.sessionIcon} />
            <span>{copy.sessionShort}</span>
          </span>
          <span>
            {copy.customerLine}{' '}
            <a className={styles.customerLink} href="/login">
              {copy.customerLink}
            </a>
          </span>
        </footer>
      </section>

      <aside className={styles.pillar} aria-label={copy.portalName}>
        <InlayPattern className={styles.pattern} />
        <div className={styles.pillarCenter}>
          <div className={styles.emblemRow} aria-hidden="true">
            <span className={styles.emblemBox}>
              <Gem size={24} strokeWidth={1.6} />
            </span>
            <span className={styles.emblemRule} />
          </div>
          <p className={styles.pillarTitle}>{copy.portalName}</p>
          <p className={styles.pillarLine}>{copy.brandLine}</p>
          <ul className={styles.directory} aria-label={copy.rolesLabel}>
            {copy.roles.map((role) => (
              <li key={role.id} className={styles.directoryRow}>
                <span className={styles.directoryRole}>{role.title}</span>
                <span className={styles.directoryScope}>{role.detail}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className={styles.pillarFooter}>{copy.sessionNote}</p>
      </aside>
    </div>
  );
}
