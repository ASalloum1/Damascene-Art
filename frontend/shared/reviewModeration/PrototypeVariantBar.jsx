// PROTOTYPE ONLY (#96 review moderation). Floating bar that switches `?variant=`
// and forces the data states. Renders nothing outside development builds.

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FlaskConical, ScanSearch } from 'lucide-react';
import { PROTOTYPE_VARIANTS, setPrototypeParam } from './useReviewModerationPrototype.js';
import styles from './PrototypeVariantBar.module.css';

const STATE_LABELS = {
  ok: ['بيانات تجريبية', 'Stand-in data'],
  'list-loading': ['القائمة: تحميل', 'List: loading'],
  'list-empty': ['القائمة: فارغة', 'List: empty'],
  'list-error': ['القائمة: خطأ', 'List: error'],
  'log-loading': ['السجل: تحميل', 'Log: loading'],
  'log-empty': ['السجل: فارغ', 'Log: empty'],
  'log-error': ['السجل: خطأ', 'Log: error'],
  'save-error': ['الحفظ: يفشل', 'Saving: fails'],
};

const isTyping = (target) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export default function PrototypeVariantBar({ variant, state, showSlots, english }) {
  const index = PROTOTYPE_VARIANTS.findIndex((v) => v.key === variant);
  const current = PROTOTYPE_VARIANTS[index];
  const step = (delta) => {
    const next = PROTOTYPE_VARIANTS[(index + delta + PROTOTYPE_VARIANTS.length) % PROTOTYPE_VARIANTS.length];
    setPrototypeParam('variant', next.key);
  };

  useEffect(() => {
    function onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
      const next = PROTOTYPE_VARIANTS[(index + (forward ? 1 : -1) + PROTOTYPE_VARIANTS.length) % PROTOTYPE_VARIANTS.length];
      setPrototypeParam('variant', next.key);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, english]);

  if (!import.meta.env.DEV || !current) return null;

  const PrevIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;

  return createPortal(
    <div
      className={styles.bar}
      role="toolbar"
      aria-label={english ? 'Prototype variants' : 'نسخ النموذج الأولي'}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
    >
      <span className={styles.tag}>
        <FlaskConical size={14} aria-hidden="true" />
        {english ? 'Prototype' : 'نموذج أولي'}
      </span>
      <button type="button" className={styles.arrow} onClick={() => step(-1)} aria-label={english ? 'Previous variant' : 'النسخة السابقة'}>
        <PrevIcon size={18} aria-hidden="true" />
      </button>
      <span className={styles.label} aria-live="polite">
        <strong>{current.key}</strong>
        <span>{current.name[english ? 'en' : 'ar']}</span>
      </span>
      <button type="button" className={styles.arrow} onClick={() => step(1)} aria-label={english ? 'Next variant' : 'النسخة التالية'}>
        <NextIcon size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={styles.toggle}
        aria-pressed={showSlots}
        onClick={() => setPrototypeParam('slots', showSlots ? '' : '1')}
        title={english ? 'Show where the review-analysis badge and filter (#238) go' : 'إظهار مكان شارة المشاعر وفلترها (#238)'}
      >
        <ScanSearch size={15} aria-hidden="true" />
        <span>{english ? 'Analysis slots' : 'أماكن التحليل'}</span>
      </button>
      <label className={styles.stateField}>
        <span className={styles.srOnly}>{english ? 'Data state' : 'حالة البيانات'}</span>
        <select value={state} onChange={(event) => setPrototypeParam('moderation-state', event.target.value === 'ok' ? '' : event.target.value)}>
          {Object.entries(STATE_LABELS).map(([value, labels]) => (
            <option key={value} value={value}>{labels[english ? 1 : 0]}</option>
          ))}
        </select>
      </label>
    </div>,
    document.body,
  );
}
