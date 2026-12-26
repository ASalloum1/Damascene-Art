import { useId, useState } from 'react';
import { isMoneyAmount } from './moneyAmount.mjs';
import { formatCurrency } from './staffCurrency.mjs';
import { toLatinDecimal } from './toLatinDigits.mjs';
import styles from './DailyWorkbench.module.css';

/**
 * @param {string} [initialText] — what the field shows when it opens
 * @param {(price: string | null, text: string) => void} onPrice — the price once it is valid, and the text as typed
 */
export default function ShippingPriceField({ english, disabled, maximum, initialText = '', onPrice }) {
  const id = useId();
  const [value, setValue] = useState(initialText);
  const [touched, setTouched] = useState(false);
  const invalid = (touched || Boolean(value)) && !isMoneyAmount(value, { max: maximum });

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
        aria-describedby={invalid ? `${id}-error` : value ? undefined : `${id}-hint`}
        onBlur={() => setTouched(true)}
        onChange={(event) => {
          const text = toLatinDecimal(event.target.value);
          setValue(text);
          onPrice(isMoneyAmount(text, { max: maximum }) ? text : null, text);
        }}
      />
      {/* The confirm button beside this field waits for the price: say so, or it is only grey. */}
      {!invalid && !value && (
        <span className={styles.priceHint} id={`${id}-hint`}>{english ? 'Type the price to turn the button on.' : 'اكتب السعر ليعمل زر التأكيد.'}</span>
      )}
      {invalid && (
        <span className={styles.priceError} id={`${id}-error`} role="status">
          {Number(value) > maximum ? (
            <>{english ? 'Maximum shipping price' : 'الحد الأقصى لسعر الشحن'} <bdi dir="ltr">{formatCurrency(maximum)}</bdi></>
          ) : english
            ? 'Enter a positive shipping price with up to two decimal places.'
            : 'أدخل سعر الشحن بمبلغ موجب ومنزلتين عشريتين كحدّ أقصى.'}
        </span>
      )}
    </div>
  );
}
