// PROTOTYPE ONLY (#250, branch prototype/250-customer-account). Remove with the prototype.
//
// The floating bar the owner uses to compare designs: previous / next variant
// (also the ← and → keys outside form fields), the page language and appearance,
// and a forced loading, empty or error state for the variants that support it.
// Development builds only.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Moon, Sun } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { PROTOTYPE_STATES, rememberVariant, setPrototypeParam, usePrototypeState } from './prototypeParams.js';
import styles from './PrototypeSwitcher.module.css';

const STATE_LABELS = {
  ar: { live: 'البيانات الحقيقية', loading: 'تحميل', empty: 'فارغ', error: 'خطأ' },
  en: { live: 'Live data', loading: 'Loading', empty: 'Empty', error: 'Error' },
};

function isTyping(target) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

/**
 * @param {{ screen: string, variants: { key: string, name: { ar: string, en: string } }[],
 *   current: string, states?: boolean }} props
 */
export function PrototypeSwitcher({ screen, variants, current, states = false }) {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const forcedState = usePrototypeState();
  const index = Math.max(0, variants.findIndex((variant) => variant.key === current));
  const active = variants[index];
  const dark = preferences.theme === 'dark'
    || (preferences.theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const go = (step) => {
    const next = variants[(index + step + variants.length) % variants.length];
    rememberVariant(screen, next.key);
    setPrototypeParam('variant', next.key);
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = variants[(index + step + variants.length) % variants.length];
      rememberVariant(screen, next.key);
      setPrototypeParam('variant', next.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, screen, variants]);

  if (!import.meta.env.DEV) return null;

  return createPortal(
    <div className={styles.bar} data-prototype-switcher dir="ltr" lang={lang} role="region" aria-label="Prototype switcher">
      <span className={styles.tag}>{lang === 'en' ? 'Prototype' : 'نموذج أولي'}</span>
      <button type="button" className={styles.icon} onClick={() => go(-1)} aria-label="Previous variant">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span className={styles.label} dir={lang === 'en' ? 'ltr' : 'rtl'}>
        <strong>{active.key}</strong> <span className={styles.name}>{active.name[lang]}</span>
      </span>
      <button type="button" className={styles.icon} onClick={() => go(1)} aria-label="Next variant">
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      <span className={styles.divider} aria-hidden="true" />
      <button
        type="button"
        className={styles.text}
        onClick={() => setPreference('language', lang === 'en' ? 'ar' : 'en')}
        aria-label={lang === 'en' ? 'التبديل إلى العربية' : 'Switch to English'}
      >
        {lang === 'en' ? 'ع' : 'EN'}
      </button>
      <button
        type="button"
        className={styles.icon}
        onClick={() => setPreference('theme', dark ? 'light' : 'dark')}
        aria-label={dark ? 'Light appearance' : 'Dark appearance'}
      >
        {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
      </button>
      {states && current !== 'A' ? (
        <select
          className={styles.select}
          value={forcedState ?? ''}
          onChange={(event) => setPrototypeParam('state', event.target.value)}
          aria-label={lang === 'en' ? 'Screen state' : 'حالة الشاشة'}
          dir={lang === 'en' ? 'ltr' : 'rtl'}
        >
          <option value="">{STATE_LABELS[lang].live}</option>
          {PROTOTYPE_STATES.map((state) => (
            <option key={state} value={state}>{STATE_LABELS[lang][state]}</option>
          ))}
        </select>
      ) : null}
    </div>,
    document.body,
  );
}
