// PROTOTYPE ONLY (#96 review moderation). Floating bar that names the chosen variant,
// shows the #238 slots and forces the data states. Renders nothing outside development builds.

import { createPortal } from 'react-dom';
import { FlaskConical, ScanSearch } from 'lucide-react';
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

export default function PrototypeVariantBar({ variant, state, showSlots, english }) {
  const current = PROTOTYPE_VARIANTS.find((v) => v.key === variant);

  if (!import.meta.env.DEV || !current) return null;

  return createPortal(
    <div
      className={styles.bar}
      role="toolbar"
      aria-label={english ? 'Prototype' : 'النموذج الأولي'}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
    >
      <span className={styles.tag}>
        <FlaskConical size={14} aria-hidden="true" />
        {english ? 'Prototype' : 'نموذج أولي'}
      </span>
      <span className={styles.label} aria-live="polite">
        <strong>{current.key}</strong>
        <span>{current.name[english ? 'en' : 'ar']}</span>
      </span>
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
