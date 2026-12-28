import { moneyAmountMessage } from '../../../../shared/moneyAmount.mjs';
import { toLatinDecimal } from '../../../../shared/toLatinDigits.mjs';
import { formatCurrency } from '../../utils/formatters.js';
import { changeDue } from '../../utils/posTotals.mjs';
import styles from './CashChange.module.css';

/**
 * What the customer handed over, and what goes back to them in the page's largest figure. Worked out here only: the
 * sale never stores it.
 *
 * @param {React.Ref<HTMLInputElement>} [field] — the amount's input
 * @param {(event: KeyboardEvent) => void} [onEnter] — Enter in the amount
 */
export default function CashChange({ total, cash, setCash, english, field, onEnter }) {
  const typed = cash.trim();
  const change = changeDue(cash, total);
  return (
    <div className={styles.cash}>
      <label className={styles.given}>
        <span>{english ? 'Cash from the customer' : 'أعطاك العميل'} <small>({english ? 'optional' : 'اختياري'})</small></span>
        <span className={styles.money}>
          <small aria-hidden="true">$</small>
          <input ref={field} type="text" dir="ltr" inputMode="decimal" autoComplete="off" value={cash}
            onChange={(event) => setCash(toLatinDecimal(event.target.value))}
            onKeyDown={onEnter ? (event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) onEnter(event); } : undefined} />
        </span>
      </label>
      <p className={styles.change} role="status" data-short={change < 0}>
        {typed && change === null ? moneyAmountMessage(english, { zero: true }) : null}
        {change === null ? null : <>
          <span>{change < 0 ? (english ? 'Still missing' : 'ينقص') : (english ? 'Give back' : 'أعد له')}</span>{' '}
          <strong><bdi dir="ltr">{formatCurrency(Math.abs(change))}</bdi></strong>
        </>}
      </p>
    </div>
  );
}
