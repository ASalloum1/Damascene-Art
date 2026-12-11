// The four steps an order goes through (new, being prepared, shipped, delivered),
// for the «طلباتي» variant C (#250): the tracking stages inside a current order's card
// and, with `size="large"`, the order page's stepper. `dates` ({ step: ISO date }) adds
// the date under each step the order has reached.
import { Check } from 'lucide-react';
import { ORDER_STATUS, formatDate } from '../format.js';
import styles from './StatusProgress.module.css';

const STEPS = ['new', 'processing', 'shipped', 'completed'];
const SHORT_DATE = { day: 'numeric', month: 'short' };

export function StatusProgress({ step, lang, size = 'small', label, dates = {} }) {
  return (
    <ol className={`${styles.progress} ${styles[size]}`} aria-label={label}>
      {STEPS.map((key, index) => {
        // Delivered is the last step: once reached it reads as done, not as in progress.
        const state = index < step || (index === step && index === STEPS.length - 1) ? 'done' : index === step ? 'current' : 'todo';
        return (
          <li key={key} className={styles.step} data-state={state} aria-current={index === step ? 'step' : undefined}>
            <span className={styles.dot} aria-hidden="true">
              {state === 'done' ? <Check size={size === 'large' ? 14 : 10} strokeWidth={2.6} /> : null}
            </span>
            <span className={styles.label}>{ORDER_STATUS[key][lang]}</span>
            {state !== 'todo' && dates[key] ? <span className={`${styles.date} tabular`}>{formatDate(dates[key], lang, size === 'large' ? undefined : SHORT_DATE)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

export default StatusProgress;
