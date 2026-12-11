// PROTOTYPE ONLY (#252). Marks a view whose data the owner forced with ?state=: what it
// shows is a stand-in, not the server's answer. Styled like the switcher, never like the store.
import styles from './ForcedStateRibbon.module.css';

const LABELS = {
  ar: { prefix: 'نموذج أولي: حالة مفروضة', loading: 'تحميل', slow: 'رد بطيء', empty: 'فارغ', error: 'خطأ', unavailable: 'الخدمة غير متاحة', limit: 'حد الاستخدام' },
  en: { prefix: 'Prototype: forced state', loading: 'Loading', slow: 'Slow answer', empty: 'Empty', error: 'Error', unavailable: 'Service unavailable', limit: 'Usage limit' },
};

export function ForcedStateRibbon({ state, english }) {
  if (!state) return null;
  const labels = LABELS[english ? 'en' : 'ar'];
  return (
    <p className={styles.ribbon} data-prototype-forced={state} dir={english ? 'ltr' : 'rtl'}>
      {labels.prefix}: {labels[state] ?? state}
    </p>
  );
}
