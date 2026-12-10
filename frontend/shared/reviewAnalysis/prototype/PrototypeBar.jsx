// PROTOTYPE ONLY (#238): the floating bar that switches the review analysis layouts
// (`?variant=`), the page state (`&state=`) and the emotion list length (`&emotions=17`).
// The arrow keys also cycle the layouts, except while typing. #122 deletes it.

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-react';
import { PROTOTYPE_STATES, PROTOTYPE_VARIANTS } from './standIn.js';
import styles from './PrototypeBar.module.css';

function typingIn(target) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export default function PrototypeBar({ variant, state, extended, english, onChange }) {
  const index = Math.max(0, PROTOTYPE_VARIANTS.findIndex((v) => v.key === variant));
  const current = PROTOTYPE_VARIANTS[index];
  const step = (delta) => PROTOTYPE_VARIANTS[(index + delta + PROTOTYPE_VARIANTS.length) % PROTOTYPE_VARIANTS.length].key;

  useEffect(() => {
    function onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || typingIn(event.target)) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        // Previous/next in reading order: in Arabic the right arrow goes back.
        const forward = (event.key === 'ArrowLeft') !== english;
        onChange({ variant: step(forward ? 1 : -1) });
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const Back = english ? ChevronLeft : ChevronRight;
  const Next = english ? ChevronRight : ChevronLeft;

  return createPortal(
    // The wrapper takes the review screens' theme (light or dark tokens); the bar sits inside it.
    <div data-review-moderation="" dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={styles.bar} role="region" aria-label={english ? 'Prototype switcher' : 'مبدّل النموذج الأولي'}>
        <span className={styles.tag}>
          <FlaskConical size={14} aria-hidden="true" />
          {english ? 'Prototype #238 · stand-in data' : 'نموذج أولي #238 · بيانات بديلة'}
        </span>
        <div className={styles.cycle}>
          <button type="button" className={styles.arrow} onClick={() => onChange({ variant: step(-1) })} aria-label={english ? 'Previous layout' : 'التصميم السابق'}>
            <Back size={16} aria-hidden="true" />
          </button>
          <span className={styles.current} aria-live="polite">
            <strong>{current.key.toUpperCase()}</strong> {english ? current.en : current.ar}
          </span>
          <button type="button" className={styles.arrow} onClick={() => onChange({ variant: step(1) })} aria-label={english ? 'Next layout' : 'التصميم التالي'}>
            <Next size={16} aria-hidden="true" />
          </button>
        </div>
        <label className={styles.field}>
          <span>{english ? 'State' : 'الحالة'}</span>
          <select value={state} onChange={(event) => onChange({ state: event.target.value === 'ready' ? undefined : event.target.value })}>
            {PROTOTYPE_STATES.map((s) => <option key={s.key} value={s.key}>{english ? s.en : s.ar}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span>{english ? 'Emotions' : 'المشاعر'}</span>
          <select value={extended ? '17' : '6'} onChange={(event) => onChange({ emotions: event.target.value === '17' ? '17' : undefined })}>
            <option value="6">{english ? '6 + neutral' : '٦ + محايد'}</option>
            <option value="17">{english ? '17 (Ekman, #247)' : '١٧ (إكمان، #247)'}</option>
          </select>
        </label>
      </div>
    </div>,
    document.body,
  );
}
