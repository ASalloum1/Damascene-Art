// PROTOTYPE ONLY (#250, branch prototype/250-customer-account). Remove with the prototype.
//
// The floating bar the owner uses to compare designs: previous / next page variant
// (also the ← and → keys while no page control has focus), previous / next store header
// (`?header=`, independent of the page), the language and appearance, and a forced
// loading, empty or error state for the variants that support it. Without `screen` it
// shows the header control only (pages with no variants of their own).
// Development builds only.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Moon, Sun } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { HEADER_KEYS, HEADER_VARIANTS } from './header/headerCopy.js';
import { PROTOTYPE_STATES, rememberVariant, setPrototypeParam, usePrototypeState, usePrototypeVariant } from './prototypeParams.js';
import styles from './PrototypeSwitcher.module.css';

const STATE_LABELS = {
  ar: { live: 'البيانات الحقيقية', loading: 'تحميل', empty: 'فارغ', error: 'خطأ' },
  en: { live: 'Live data', loading: 'Loading', empty: 'Empty', error: 'Error' },
};

// The arrow keys belong to the page whenever one of its controls has focus (tabs and
// rating stars use them too); they switch variants only from the page itself or the bar.
function pageControlFocused(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target === document.body || target === document.documentElement) return false;
  if (target.closest('[data-prototype-switcher]')) return target.tagName === 'SELECT';
  return true;
}

/**
 * @param {{ screen?: string, variants?: { key: string, name: { ar: string, en: string } }[],
 *   current?: string, states?: boolean }} props
 */
export function PrototypeSwitcher({ screen, variants = [], current, states = false }) {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const forcedState = usePrototypeState();
  const index = Math.max(0, variants.findIndex((variant) => variant.key === current));
  const active = variants[index];
  const header = usePrototypeVariant('header', HEADER_KEYS, 'header');
  const headerIndex = Math.max(0, HEADER_KEYS.indexOf(header));
  const goHeader = (step) => {
    const next = HEADER_VARIANTS[(headerIndex + step + HEADER_VARIANTS.length) % HEADER_VARIANTS.length];
    rememberVariant('header', next.key);
    setPrototypeParam('header', next.key);
  };
  const dark = preferences.theme === 'dark'
    || (preferences.theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const go = (step) => {
    const next = variants[(index + step + variants.length) % variants.length];
    rememberVariant(screen, next.key);
    setPrototypeParam('variant', next.key);
  };

  useEffect(() => {
    if (!variants.length) return undefined;
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || pageControlFocused(event.target)) return;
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
      {active ? (
        <>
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
        </>
      ) : null}
      <button type="button" className={styles.icon} onClick={() => goHeader(-1)} aria-label="Previous header">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span className={styles.label} dir={lang === 'en' ? 'ltr' : 'rtl'} title={HEADER_VARIANTS[headerIndex].name[lang]}>
        <span className={styles.headerTag}>{lang === 'en' ? 'Header' : 'الترويسة'}</span>
        {' '}<strong>{header}</strong>{' '}
        <span className={`${styles.name} ${active ? styles.headerName : ''}`}>{HEADER_VARIANTS[headerIndex].name[lang]}</span>
      </span>
      <button type="button" className={styles.icon} onClick={() => goHeader(1)} aria-label="Next header">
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
