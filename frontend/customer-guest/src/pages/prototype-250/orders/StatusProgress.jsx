// The four steps an order goes through (new, being prepared, shipped, delivered),
// for the «طلباتي» variant C (#250). `size="large"` is the order page's stepper.
import { Check } from 'lucide-react';
import { ORDER_STATUS } from '../format.js';
import styles from './StatusProgress.module.css';

const STEPS = ['new', 'processing', 'shipped', 'completed'];

export function StatusProgress({ step, lang, size = 'small', label }) {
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
          </li>
        );
      })}
    </ol>
  );
}

export default StatusProgress;
