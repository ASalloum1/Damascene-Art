// PROTOTYPE ONLY (#230 support tab). Floating bar that switches the layout
// (`?variant=`), the start form's photo control (`?photo=`) and a forced photo
// state (`?photo-state=`). Renders nothing outside development builds.

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-react';
import { FORCED_STATES, LAYOUTS, PHOTO_CONTROLS, setPrototypeParam } from './supportInboxPrototype.js';
import styles from './PrototypeVariantBar.module.css';

const isTyping = (target) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// Keeps the page's last controls scrollable above the fixed bar.
export function PrototypeBarSpacer() {
  return <div className={styles.spacer} aria-hidden="true" />;
}

export default function PrototypeVariantBar({ prototype, english }) {
  const index = LAYOUTS.findIndex((l) => l.key === prototype.layout);
  const current = LAYOUTS[index];
  const go = (delta) => {
    const next = LAYOUTS[(index + delta + LAYOUTS.length) % LAYOUTS.length];
    setPrototypeParam('photo', '');
    setPrototypeParam('variant', next.key);
  };

  useEffect(() => {
    function onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
      const next = LAYOUTS[(index + (forward ? 1 : -1) + LAYOUTS.length) % LAYOUTS.length];
      setPrototypeParam('photo', '');
      setPrototypeParam('variant', next.key);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, english]);

  if (!import.meta.env.DEV || !current) return null;

  const PrevIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;
  const lang = english ? 'en' : 'ar';

  return createPortal(
    <div className={styles.bar} role="toolbar" aria-label={english ? 'Prototype variants' : 'نسخ النموذج الأولي'} dir={english ? 'ltr' : 'rtl'} lang={lang}>
      <span className={styles.tag}>
        <FlaskConical size={14} aria-hidden="true" />
        <span>{english ? 'Prototype' : 'نموذج أولي'}</span>
      </span>
      <button type="button" className={styles.arrow} onClick={() => go(-1)} aria-label={english ? 'Previous layout' : 'التخطيط السابق'}>
        <PrevIcon size={18} aria-hidden="true" />
      </button>
      <span className={styles.label} aria-live="polite">
        <strong>{current.key}</strong>
        <span>{current.name[lang]}</span>
      </span>
      <button type="button" className={styles.arrow} onClick={() => go(1)} aria-label={english ? 'Next layout' : 'التخطيط التالي'}>
        <NextIcon size={18} aria-hidden="true" />
      </button>
      <label className={styles.stateField}>
        <span className={styles.srOnly}>{english ? 'Photo control' : 'زر الصورة'}</span>
        <select value={prototype.photo} onChange={(event) => setPrototypeParam('photo', event.target.value === current.photo ? '' : event.target.value)}>
          {PHOTO_CONTROLS.map((p) => (
            <option key={p.key} value={p.key}>
              {english ? `Photo ${p.key}: ${p.name.en}` : `الصورة ${p.key}: ${p.name.ar}`}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.stateField}>
        <span className={styles.srOnly}>{english ? 'Photo state' : 'حالة الصورة'}</span>
        <select value={prototype.state} onChange={(event) => setPrototypeParam('photo-state', event.target.value === 'live' ? '' : event.target.value)}>
          {Object.entries(FORCED_STATES).map(([value, labels]) => (
            <option key={value} value={value}>{labels[english ? 1 : 0]}</option>
          ))}
        </select>
      </label>
    </div>,
    document.body,
  );
}
