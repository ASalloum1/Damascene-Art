// Prototype-only (#276, branch prototype/276-staff-login) floating bottom switcher bar.
// Cycles Baseline <-> A (A1 placement); ?prefs=2|3 and ?variant=b|c remain reachable by URL.
// Hidden in production builds (`!import.meta.env.DEV`).
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Moon, Sun } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import {
  LEGACY_URL_META,
  setStaffLoginSelection,
  STAFF_LOGIN_SWITCHER_ITEMS,
} from './staffLoginPrototype.mjs';
import styles from './StaffLoginPrototypeSwitcher.module.css';

function pageControlFocused(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target === document.body || target === document.documentElement) return false;
  if (target.closest('[data-prototype-switcher]')) return target.tagName === 'SELECT';
  return true;
}

export function StaffLoginPrototypeSwitcher({ currentVariant, currentPrefs }) {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const isLegacyPrefs = currentVariant === 'a' && currentPrefs !== '1';
  const matchedIndex = isLegacyPrefs
    ? -1
    : STAFF_LOGIN_SWITCHER_ITEMS.findIndex((item) => item.variant === currentVariant);
  const legacyKey = isLegacyPrefs ? `a${currentPrefs}` : currentVariant;
  const legacyMeta = legacyKey ? LEGACY_URL_META[legacyKey] : null;
  const active = matchedIndex >= 0
    ? STAFF_LOGIN_SWITCHER_ITEMS[matchedIndex]
    : legacyMeta ?? STAFF_LOGIN_SWITCHER_ITEMS[0];
  const dark = preferences.theme === 'dark'
    || (preferences.theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const cycle = (step) => {
    const baseIndex = matchedIndex >= 0 ? matchedIndex : 0;
    const next = STAFF_LOGIN_SWITCHER_ITEMS[
      (baseIndex + step + STAFF_LOGIN_SWITCHER_ITEMS.length) % STAFF_LOGIN_SWITCHER_ITEMS.length
    ];
    setStaffLoginSelection(next.variant);
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || pageControlFocused(event.target)) {
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const baseIndex = matchedIndex >= 0 ? matchedIndex : 0;
      const next = STAFF_LOGIN_SWITCHER_ITEMS[
        (baseIndex + step + STAFF_LOGIN_SWITCHER_ITEMS.length) % STAFF_LOGIN_SWITCHER_ITEMS.length
      ];
      setStaffLoginSelection(next.variant);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [matchedIndex]);

  if (!import.meta.env.DEV) return null;

  return createPortal(
    <div
      className={`${styles.bar} ${currentVariant === 'a' ? styles.barStandalone : ''}`}
      data-prototype-switcher
      dir="ltr"
      lang={lang}
      role="region"
      aria-label={lang === 'en' ? 'Staff login prototype switcher' : 'مبدّل نسخ النموذج الأولي'}
    >
      <span className={styles.tag}>{lang === 'en' ? 'Prototype #276' : 'نموذج 276'}</span>
      <button
        type="button"
        className={styles.icon}
        onClick={() => cycle(-1)}
        aria-label={lang === 'en' ? 'Previous variant' : 'النسخة السابقة'}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span className={styles.label} dir={lang === 'en' ? 'ltr' : 'rtl'}>
        <strong>{active.label}</strong>
        <span className={styles.name}>{active.name[lang]}</span>
      </span>
      <button
        type="button"
        className={styles.icon}
        onClick={() => cycle(1)}
        aria-label={lang === 'en' ? 'Next variant' : 'النسخة التالية'}
      >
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
        aria-label={dark
          ? (lang === 'en' ? 'Switch to light theme' : 'المظهر الفاتح')
          : (lang === 'en' ? 'Switch to dark theme' : 'المظهر الداكن')}
      >
        {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
      </button>
    </div>,
    document.body,
  );
}
