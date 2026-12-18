import { useId, useState } from 'react';
import { toLatinDigits } from './toLatinDigits.mjs';
import styles from './DailyWorkbench.module.css';

function validPrice(text) {
  return /^(?:\d+|\d*\.\d{1,2})$/.test(text) && Number(text) > 0 && Number(text) <= 9999.99;
}

export default function ShippingPriceField({ english, disabled, onPrice, showToast }) {
  const id = useId();
  const [value, setValue] = useState('');
  const invalid = Boolean(value) && !validPrice(value);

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
        aria-invalid={invalid}
        onBlur={() => {
          if (invalid) showToast({
            type: 'error',
            message: english
              ? 'Enter a shipping price from $0.01 to $9,999.99 with up to two decimal places.'
              : 'أدخل سعر الشحن بين \u2066$0.01\u2069 و\u2066$9,999.99\u2069 بمنزلتين عشريتين كحدّ أقصى.',
          });
        }}
        onChange={(event) => {
          const text = toLatinDigits(event.target.value).replace(/\u066b/g, '.');
          setValue(text);
          onPrice(validPrice(text) ? text : null);
        }}
      />
    </div>
  );
}
