import { Check } from 'lucide-react';
import { toArabicNum } from '../utils/formatters.js';
import styles from './FulfillmentTimeline.module.css';

const STEPS = ['حصة محجوزة في المصدر', 'في الطريق إلى الأونلاين', 'استلام مؤكد'];
const ACTIVE_STEP = { reserved: 0, shortage: 0, in_transit: 1, received: 2 };
const TERMINAL = {
  replaced: 'استُبدلت بمصدر بديل',
  cancelled_at_source: 'أُعيدت الكمية إلى المصدر',
  cancelled_received: 'أُعيدت الكمية إلى رصيد الأونلاين',
  cancelled_shortage: 'أُلغي البلاغ عن النقص',
};

export default function FulfillmentTimeline({ status }) {
  if (TERMINAL[status]) {
    return <p className={styles.terminal} role="status">{TERMINAL[status]}</p>;
  }

  const active = ACTIVE_STEP[status] ?? 0;

  return (
    <ol className={styles.timeline} aria-label="مسار استلام الحصة">
      {STEPS.map((label, index) => (
        <li
          key={label}
          className={`${styles.step} ${index < active ? styles.complete : ''} ${index === active ? styles.current : ''}`}
          aria-current={index === active ? 'step' : undefined}
        >
          <span className={styles.marker} aria-hidden="true">{index < active ? <Check size={14} /> : toArabicNum(index + 1)}</span>
          <span className={styles.label}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
