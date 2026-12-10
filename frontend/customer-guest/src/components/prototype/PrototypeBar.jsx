// PROTOTYPE ONLY (issue #96 review prototypes): the floating variant switcher.
// It never renders in a production build. ?bar=0 hides it for clean screenshots.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, FlaskConical, ExternalLink } from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { prototypeSearch, setPrototypeParams, usePrototypeParam } from './prototypeUrl.js';
import styles from './PrototypeBar.module.css';

function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [role="radiogroup"], [role="tablist"]'));
}

export function PrototypeBar({ element, variants, controls = [], notes = {}, links = [], actions = [], carryParams = [] }) {
  const { preferences, setPreference } = useAuthPreferences();
  const english = preferences.language === 'en';
  const variantKey = usePrototypeParam('variant', variants[0].key);
  const hidden = usePrototypeParam('bar', '1') === '0';
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 560px)').matches);
  const barRef = useRef(null);
  const idBase = useId();
  const index = Math.max(0, variants.findIndex((v) => v.key === variantKey));
  const current = variants[index];

  useEffect(() => {
    function onKeyDown(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = variants[(index + step + variants.length) % variants.length];
      setPrototypeParams({ variant: next.key });
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [index, variants]);

  // Floating UI under test (D's prompt) reads this offset to stay above the bar.
  useEffect(() => {
    const root = document.documentElement;
    const bar = barRef.current;
    if (!bar) {
      root.style.removeProperty('--prototype-bar-offset');
      return undefined;
    }
    const observer = new ResizeObserver(() => root.style.setProperty('--prototype-bar-offset', `${bar.offsetHeight + 16}px`));
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--prototype-bar-offset');
    };
  }, [hidden]);

  if (!import.meta.env.DEV || hidden) return null;

  const cycle = (step) => {
    const next = variants[(index + step + variants.length) % variants.length];
    setPrototypeParams({ variant: next.key });
  };
  const note = notes[current.key];
  const search = prototypeSearch(['variant', ...carryParams]);

  return (
    <aside
      ref={barRef}
      className={styles.bar}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      aria-label={english ? 'Prototype switcher' : 'مبدّل النموذج الأولي'}
      data-collapsed={collapsed ? 'true' : 'false'}
    >
      <div className={styles.row}>
        <span className={styles.tag}>
          <FlaskConical size={14} aria-hidden="true" />
          {english ? 'Prototype, stand-in data' : 'نموذج أولي، بيانات تجريبية'}
        </span>
        <div className={styles.switcher} dir="ltr">
          <button type="button" className={styles.arrow} onClick={() => cycle(-1)} aria-label={english ? 'Previous variant' : 'البديل السابق'}>
            <ChevronLeft size={18} />
          </button>
          <span className={styles.label} aria-live="polite" dir={english ? 'ltr' : 'rtl'}>
            <strong>{element} {current.key}</strong>
            <span>{english ? current.nameEn : current.name}</span>
          </span>
          <button type="button" className={styles.arrow} onClick={() => cycle(1)} aria-label={english ? 'Next variant' : 'البديل التالي'}>
            <ChevronRight size={18} />
          </button>
        </div>
        <button
          type="button"
          className={styles.collapse}
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          aria-label={english ? 'Show or hide prototype controls' : 'إظهار أدوات النموذج أو إخفاؤها'}
        >
          {collapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {collapsed ? null : (
        <div className={styles.controls}>
          {controls.filter((c) => !c.when || c.when(current.key)).map((control) => (
            <ControlSelect key={control.param} control={control} english={english} id={`${idBase}-${control.param}`} />
          ))}
          <label className={styles.field} htmlFor={`${idBase}-lang`}>
            <span>{english ? 'Language' : 'اللغة'}</span>
            <select id={`${idBase}-lang`} value={preferences.language} onChange={(e) => setPreference('language', e.target.value)}>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className={styles.field} htmlFor={`${idBase}-theme`}>
            <span>{english ? 'Theme' : 'المظهر'}</span>
            <select id={`${idBase}-theme`} value={preferences.theme} onChange={(e) => setPreference('theme', e.target.value)}>
              <option value="light">{english ? 'Light' : 'فاتح'}</option>
              <option value="dark">{english ? 'Dark' : 'داكن'}</option>
              <option value="system">{english ? 'System' : 'النظام'}</option>
            </select>
          </label>
          {note ? <p className={styles.note}>{english ? note.en : note.ar}</p> : null}
          {actions.map((action) => (
            <button key={action.en} type="button" className={styles.action} onClick={action.onClick}>
              {english ? action.en : action.ar}
            </button>
          ))}
          {links.map((link) => (
            <a key={link.path} className={styles.link} href={`${link.path}${search}`}>
              <ExternalLink size={13} aria-hidden="true" />
              {english ? link.en : link.ar}
            </a>
          ))}
        </div>
      )}
    </aside>
  );
}

function ControlSelect({ control, english, id }) {
  const value = usePrototypeParam(control.param, control.fallback);
  return (
    <label className={styles.field} htmlFor={id}>
      <span>{english ? control.labelEn : control.label}</span>
      <select id={id} value={value} onChange={(e) => setPrototypeParams({ [control.param]: e.target.value })}>
        {control.options.map((option) => (
          <option key={option.value} value={option.value}>{english ? option.en : option.ar}</option>
        ))}
      </select>
    </label>
  );
}

export default PrototypeBar;
