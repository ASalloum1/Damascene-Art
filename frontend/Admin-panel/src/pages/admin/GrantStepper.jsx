// The resulting online grant of one product: − and + or manual typing (owner decision 2026-12-05).
import { Minus, Plus } from 'lucide-react';
import styles from './GrantStepper.module.css';

export default function GrantStepper({ product, value, onChange, english, label, invalid, describedBy }) {
  const number = Number(value) || 0;
  return (
    <div className={styles.stepper}>
      <button
        type="button"
        aria-label={english ? `Decrease ${product.name} grant` : `إنقاص منحة ${product.name}`}
        disabled={number <= (product.consumed_quantity ?? 0)}
        onClick={() => onChange(String(number - 1))}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <label className={styles.inputHit}>
        <input
          className={styles.input}
          type="text"
          inputMode="numeric"
          aria-label={label}
          value={value}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <button
        type="button"
        aria-label={english ? `Increase ${product.name} grant` : `زيادة منحة ${product.name}`}
        disabled={number >= product.warehouse_quantity}
        onClick={() => onChange(String(number + 1))}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
