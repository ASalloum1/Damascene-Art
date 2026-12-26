import { isMoneyAmount, moneyAmountMessage } from '../moneyAmount.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import c from '../ui/controls.module.css';

/** The amount field, with our own message under it while the typed amount is not allowed. */
export default function AmountInput({ id, name, value, limits, untouched = value === '', isEn, busy, onChange, testId, first }) {
  const invalid = !untouched && !isMoneyAmount(value, limits);
  return (
    <>
      <input
        id={id}
        name={name}
        autoComplete="off"
        inputMode="decimal"
        data-testid={testId}
        data-first-field={first}
        type="number"
        min={limits.zero ? '0' : '0.01'}
        max={limits.max}
        step="0.01"
        dir="ltr"
        className={c.field}
        value={value}
        disabled={busy}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid ? (
        <span className={c.error} id={`${id}-error`} role="status">{isolateMoney(moneyAmountMessage(isEn, limits))}</span>
      ) : null}
    </>
  );
}
