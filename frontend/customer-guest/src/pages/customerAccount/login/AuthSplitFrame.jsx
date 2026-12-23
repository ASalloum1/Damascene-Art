// Variant B frame of the #250 sign-in and register screens: a navy brand panel with
// a Damascene inlay lattice beside the open form; on a phone the panel is a short band.
import { Heart, MapPin, Package } from 'lucide-react';
import { StoreMark, StoreName } from '../../../../../shared/StoreBrand.jsx';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from './authCopy.js';
import { InlayPattern } from './InlayPattern.jsx';
import '../accountSurface.css';
import styles from './AuthSplitFrame.module.css';

const KEEP_ICONS = [Package, Heart, MapPin];

export function AuthSplitFrame({ line, children }) {
  const { lang, dir, theme } = useAccountLanguage();
  const copy = AUTH_COPY[lang];
  return (
    <div className={`account-surface ${styles.surface}`} lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.frame}>
        <aside className={styles.panel}>
          <InlayPattern className={styles.pattern} />
          <div className={styles.panelBody}>
            <p className={styles.brand}>
              <StoreMark place="signIn" size={32} strokeWidth={1.5} className={styles.mark} />
              <StoreName />
            </p>
            <p className={styles.line}>{line}</p>
            <ul className={styles.keeps} aria-label={lang === 'en' ? 'Your account keeps' : 'ما يحفظه حسابك'}>
              {copy.keeps.map((item, index) => {
                const Icon = KEEP_ICONS[index];
                return (
                  <li key={item}>
                    <Icon size={16} aria-hidden="true" />
                    {item}
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
        <div className={styles.formSide}>
          <div className={styles.formColumn}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
