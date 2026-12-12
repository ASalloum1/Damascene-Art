// PROTOTYPE ONLY (#244). Floating bar that switches `?variant=` (arrows or the
// keyboard's left/right keys), forces a data state, and can carry extra controls.
// Renders nothing outside development builds.

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FlaskConical, Languages, Moon, Sun } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { goToPrototypeHref } from './prototypeUrl.js';
import styles from './PrototypeVariantBar.module.css';

const isTyping = (target) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * @param variants `{ key, name: { ar, en }, href }[]`
 * @param current the active variant key
 * @param states optional `{ value, ar, en }[]` for the data-state select
 * @param withPreferences adds language and theme toggles (the storefront has no header control for them)
 * @param clearCorner on phones, sits above a corner button (the storefront's chat button)
 */
export default function PrototypeVariantBar({
  variants,
  current,
  states = null,
  stateValue = 'ok',
  onStateChange,
  withPreferences = false,
  clearCorner = false,
  children = null,
}) {
  const { preferences, setPreference } = useAuthPreferences();
  const english = preferences.language === 'en';
  const index = variants.findIndex((v) => v.key === current);
  const active = variants[index];

  useEffect(() => {
    function onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
      const next = variants[(index + (forward ? 1 : -1) + variants.length) % variants.length];
      goToPrototypeHref(next.href);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, english, variants]);

  if (!import.meta.env.DEV || !active) return null;

  const step = (delta) => goToPrototypeHref(variants[(index + delta + variants.length) % variants.length].href);
  const PrevIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;
  const dark = preferences.theme === 'dark'
    || (preferences.theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  return createPortal(
    <div
      className={styles.bar}
      data-clear-corner={clearCorner ? '' : undefined}
      role="toolbar"
      aria-label={english ? 'Prototype variants' : 'نسخ النموذج الأولي'}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
    >
      <span className={styles.tag}>
        <FlaskConical size={14} aria-hidden="true" />
        <span>{english ? 'Prototype' : 'نموذج أولي'}</span>
      </span>
      <button type="button" className={styles.arrow} onClick={() => step(-1)} aria-label={english ? 'Previous variant' : 'النسخة السابقة'}>
        <PrevIcon size={18} aria-hidden="true" />
      </button>
      <span className={styles.label} aria-live="polite">
        <strong>{active.key}</strong>
        <span>{active.name[english ? 'en' : 'ar']}</span>
      </span>
      <button type="button" className={styles.arrow} onClick={() => step(1)} aria-label={english ? 'Next variant' : 'النسخة التالية'}>
        <NextIcon size={18} aria-hidden="true" />
      </button>
      {children}
      {states ? (
        <label className={styles.stateField}>
          <span className={styles.srOnly}>{english ? 'Data state' : 'حالة البيانات'}</span>
          <select value={stateValue} onChange={(event) => onStateChange(event.target.value)}>
            {states.map((state) => (
              <option key={state.value} value={state.value}>{english ? state.en : state.ar}</option>
            ))}
          </select>
        </label>
      ) : null}
      {withPreferences ? (
        <>
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setPreference('language', english ? 'ar' : 'en')}
            aria-label={english ? 'Switch to Arabic' : 'التبديل إلى الإنكليزية'}
            title={english ? 'Switch to Arabic' : 'التبديل إلى الإنكليزية'}
          >
            <Languages size={15} aria-hidden="true" />
            <span>{english ? 'عربي' : 'EN'}</span>
          </button>
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setPreference('theme', dark ? 'light' : 'dark')}
            aria-label={dark ? (english ? 'Light theme' : 'المظهر الفاتح') : (english ? 'Dark theme' : 'المظهر الداكن')}
            title={dark ? (english ? 'Light theme' : 'المظهر الفاتح') : (english ? 'Dark theme' : 'المظهر الداكن')}
          >
            {dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
          </button>
        </>
      ) : null}
    </div>,
    document.body,
  );
}

/** A bar button styled like the bar's own toggles, for extra prototype controls. */
export function PrototypeBarButton({ icon: Icon, label, onClick, pressed }) {
  return (
    <button type="button" className={styles.toggle} onClick={onClick} aria-pressed={pressed} title={label}>
      {Icon ? <Icon size={15} aria-hidden="true" /> : null}
      <span>{label}</span>
    </button>
  );
}

/** A bar select styled like the data-state select, for extra prototype choices. */
export function PrototypeBarSelect({ label, value, options, onChange }) {
  return (
    <label className={styles.stateField}>
      <span className={styles.srOnly}>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} title={label}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
