// Variant A (#276): Split brand panel adapted from approved Customer Login B (#250).
// Supports 3 preference-control placements via ?variant=a&prefs=1|2|3.
import { ArrowLeft, ArrowRight, Building2, Gem, Globe, Store } from 'lucide-react';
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

function resolveStoreHref(standaloneRole) {
  if (!standaloneRole) return '/';
  const customerPort = import.meta.env.VITE_STANDALONE_CUSTOMER_PORT;
  if (!customerPort || !/^\d+$/.test(String(customerPort))) return null;
  if (typeof window === 'undefined') return null;
  const url = new URL('/', window.location.origin);
  url.port = String(customerPort);
  return url.toString();
}

function BackToStoreLink({ href, lang, label, onNavy = false }) {
  if (!href) return null;
  const ArrowIcon = lang === 'en' ? ArrowLeft : ArrowRight;
  return (
    <a className={onNavy ? styles.storeLinkOnNavy : styles.storeLinkOnSurface} href={href}>
      <ArrowIcon size={15} aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
}

export default function StaffLoginVariantA({ standaloneRole, prefsPlacement = '1' }) {
  const { preferences } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const copy = STAFF_LOGIN_COPY[lang];
  const login = useStaffLogin({ standaloneRole });
  const showState = login.checking || login.unavailable || Boolean(login.destinationUnavailable);
  const storeHref = resolveStoreHref(standaloneRole);

  const prefsInPanel = prefsPlacement === '1';
  const prefsInTopBar = prefsPlacement === '2';
  const prefsUnderForm = prefsPlacement === '3';

  const card = (
    <div className={styles.frame}>
      <aside className={`${styles.panel} ${prefsInPanel ? styles.panelWithUtility : ''}`}>
        <InlayPattern className={styles.pattern} />
        {prefsInPanel ? (
          <div className={styles.panelUtility}>
            <BackToStoreLink href={storeHref} lang={lang} label={copy.backToStore} onNavy />
            <CompactPreferenceSelects onNavy />
          </div>
        ) : null}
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
        <div className={styles.formColumn}>
          {showState ? (
            <StaffStatePanel login={login} lang={lang} />
          ) : (
            <>
              <header className={styles.header}>
                <h1 className={styles.heading}>{copy.title}</h1>
                <p className={styles.subtitle}>{copy.subtitle}</p>
              </header>
              <StaffCredentialsForm login={login} lang={lang} rememberStyle="plain" />
            </>
          )}

          {prefsUnderForm ? (
            <div className={styles.formFooterBar}>
              <div className={styles.footerLinks}>
                <a className={styles.footerLink} href="/login">
                  {copy.customerLink}
                </a>
                {storeHref ? (
                  <>
                    <span className={styles.footerDot} aria-hidden="true">·</span>
                    <a className={styles.storeLinkOnSurface} href={storeHref}>
                      {copy.backToStore}
                    </a>
                  </>
                ) : null}
              </div>
              <CompactPreferenceSelects />
            </div>
          ) : !showState ? (
            <p className={styles.footerNote}>
              {copy.customerLine}{' '}
              <a className={styles.footerLink} href="/login">
                {copy.customerLink}
              </a>
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );

  if (prefsInTopBar) {
    return (
      <div
        className={`staff-login-surface ${styles.surfaceTopBar}`}
        lang={lang}
        dir={dir}
        data-auth-theme={preferences.theme}
      >
        <div className={styles.slimTopBar}>
          <div className={styles.slimTopBarInner}>
            <BackToStoreLink href={storeHref} lang={lang} label={copy.backToStore} />
            <CompactPreferenceSelects />
          </div>
        </div>
        <div className={styles.cardStage}>{card}</div>
      </div>
    );
  }

  return (
    <div
      className={`staff-login-surface ${styles.surface}`}
      lang={lang}
      dir={dir}
      data-auth-theme={preferences.theme}
    >
      {card}
    </div>
  );
}
