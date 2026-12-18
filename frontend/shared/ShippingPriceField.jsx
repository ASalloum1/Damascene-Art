import { useId, useState } from 'react';
import { toLatinDigits } from './toLatinDigits.mjs';
import styles from './DailyWorkbench.module.css';

export default function ShippingPriceField({ english, disabled, onPrice }) {
  const id = useId();
  const [value, setValue] = useState('');
  const valid = (text) => /^\d+(?:\.\d{1,2})?$/.test(text) && Number(text) > 0 && Number(text) <= 9999.99;

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{english ? 'Agreed shipping price in USD' : 'سعر الشحن المتفق عليه بالدولار'}</label>
      <input
        id={id}
        className={styles.input}
        name="agreed_shipping_price"
        dir="ltr"
        inputMode="decimal"
        autoComplete="off"
        required
        disabled={disabled}
        value={value}
        aria-invalid={Boolean(value) && !valid(value)}
        onChange={(event) => {
          const text = toLatinDigits(event.target.value).replace(/\u066b/g, '.');
          setValue(text);
          onPrice(valid(text) ? text : null);
        }}
      />
    </div>
  );
}
