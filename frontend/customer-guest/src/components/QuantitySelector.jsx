import { Minus, Plus } from 'lucide-react';
import styles from './QuantitySelector.module.css';

export function QuantitySelector({ value, onChange, min = 1, max = 999, english = false, disabled = false, invalid = false }) {
  const handleDecrement = () => {
    if (value > min) onChange((v) => v - 1);
  };

  const handleIncrement = () => {
    if (value < max) onChange((v) => v + 1);
  };

  return (
    <div className={invalid ? `${styles.container} input-error` : styles.container}>
      <button
        type="button"
        className={styles.btn}
        onClick={handleDecrement}
        disabled={disabled || value <= min}
        aria-label={english ? 'Decrease quantity' : 'تقليل الكمية'}
      >
        <Minus size={14} />
      </button>

      <bdi dir="ltr" className={styles.value}>{value}</bdi>

      <button
        type="button"
        className={styles.btn}
        onClick={handleIncrement}
        disabled={disabled || value >= max}
        aria-label={english ? 'Increase quantity' : 'زيادة الكمية'}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

export default QuantitySelector;
