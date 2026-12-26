import { formatMoney, toCents } from '../dailyWorkbenchHelpers.mjs';
import AmountInput from '../home/AmountInput.jsx';
import { isMoneyAmount } from '../moneyAmount.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { balanceText, calculatedBalance } from './tillBalance.js';
import styles from '../DailyWorkbench.module.css';

const isCount = (value) => isMoneyAmount(value, { zero: true });

const countFormId = (site) => `cash-count-form-${site.store_id}`;
const canSaveCount = (site, value) => isCount(value) && calculatedBalance(site) != null;

/** Sends the count's form from wherever it stands, in the form or in the popup's footer. */
export function SaveCountButton({ site, value, isEn, busy }) {
  return (
    <button
      type="submit"
      form={countFormId(site)}
      className={styles.primaryBtn}
      data-testid={`cash-count-submit-${site.store_id}`}
      disabled={busy || !canSaveCount(site, value)}
    >
      {busy
        ? (isEn ? 'Saving…' : 'جارٍ الحفظ…')
        : (isEn ? 'Save Count' : 'حفظ العدّ الفعلي')}
    </button>
  );
}

/** Opens empty, so the count is never the calculated balance by default (ADR 0013). With `leads` the count is what the popup is for: its
    field has the focus and the button stands in the footer. */
export default function CashCountForm({ site, value, onChange, lang, isEn, busy, onSave, leads = false }) {
  const calculatedCents = toCents(calculatedBalance(site));
  const calculatedText = balanceText(site, lang);
  const diffCents = isCount(value) && calculatedCents !== null ? toCents(value) - calculatedCents : null;

  function submit(event) {
    event.preventDefault();
    if (!busy && canSaveCount(site, value)) onSave(value, calculatedBalance(site));
  }

  return (
    <form id={countFormId(site)} className={styles.stack10} noValidate onSubmit={submit}>
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label htmlFor={`cash-count-${site.store_id}`}>
            {isEn ? <>Physical Cash Counted (<bdi>{storeDisplayName(site, true)}</bdi>)</> : <>المبلغ المعدود فعلياً (<bdi>{site.store_name}</bdi>)</>}
          </label>
          <AmountInput
            id={`cash-count-${site.store_id}`}
            name="actual_amount"
            testId={`cash-count-input-${site.store_id}`}
            value={value}
            limits={{ zero: true }}
            first={leads}
            isEn={isEn}
            busy={busy}
            onChange={onChange}
          />
        </div>
        {leads ? null : <SaveCountButton site={site} value={value} isEn={isEn} busy={busy} />}
      </div>

      {diffCents !== null ? (
        <div className={`${styles.varianceNotice} ${diffCents === 0 ? styles.varianceMatch : styles.varianceDiff}`} role="status">
          {isolateMoney(diffCents === 0 ? (
            isEn
              ? `Matches calculated balance (${calculatedText}). Saving records this count silently without alerting the Stores Manager.`
              : `مطابق تماماً للرصيد المحسوب (${calculatedText}). يُحفظ في السجل دون إرسال إشعار لمدير المتاجر.`
          ) : (
            isEn
              ? `Variance detected before saving: ${diffCents < 0 ? `${formatMoney(Math.abs(diffCents) / 100, lang)} shortage` : `${formatMoney(diffCents / 100, lang)} surplus`} vs calculated ${calculatedText}. You may recount, or save to notify the Stores Manager.`
              : `فرق قبل الحفظ: ${diffCents < 0 ? `نقص ${formatMoney(Math.abs(diffCents) / 100, lang)}` : `زيادة ${formatMoney(diffCents / 100, lang)}`} عن المحسوب (${calculatedText}). يمكنك إعادة العدّ أو الحفظ مع إشعار مدير المتاجر.`
          ))}
        </div>
      ) : null}
    </form>
  );
}
