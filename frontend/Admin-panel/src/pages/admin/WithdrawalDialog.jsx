// Taking cash out of a store into the management treasury (#114, #116, decisions in #99 and ADR 0019). The Treasury
// Management page and the Admin home both open it.
import { useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, ChevronUp } from 'lucide-react';
import {
  ApiError,
  createTreasuryCashCount,
  createTreasuryVarianceAdjustment,
  createTreasuryWithdrawal,
  describeApiError,
  fetchManagementTreasury,
} from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Badge from '../../../../shared/ui/Badge.jsx';
import c from '../../../../shared/ui/controls.module.css';
import { describeCashCountStatus, formatMoney, formatSignedMoney } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { isolateText } from '../../../../shared/textDirection.js';
import { isolateMoney, nameAndMoney } from '../../../../shared/inlineValue.jsx';
import { isMoneyAmount } from '../../../../shared/moneyAmount.mjs';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { CORRECTION_COPY, correctionConflict } from './treasuryCorrectionsModel.js';
import { TREASURY_COPY } from './treasuryCopy.js';
import { cents, decimal, newIdempotencyKey } from './treasuryMoney.js';
import styles from './WithdrawalDialog.module.css';

// The largest amount the treasury requests accept.
const LARGEST_AMOUNT = 999999999999.99;
const BADGE = { calm: 'calm', success: 'success', warning: 'warning', danger: 'danger' };

function newWithdrawalKeys() {
  return { count: newIdempotencyKey(), adjustment: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
}

/**
 * @param {{ site: object | null } | null} request — `site` is the store whose button was pressed. Without one the window
 *   stands on the first store with cash, as in the approved R-TRS window (owner, 2026-12-15, #165).
 */
export default function WithdrawalDialog({ request, sites, ...props }) {
  if (!request) return null;
  const initialSite = request.site ?? sites.find((site) => cents(site.balance) > 0) ?? sites[0] ?? null;
  return <WithdrawSiteForm initialSite={initialSite} sites={sites} {...props} />;
}

// The chosen balance stays as it was read until the store is changed or a conflict loads it again, so an open window
// never withdraws from another balance than the one it shows.
function WithdrawSiteForm({ initialSite, sites, managementBalance, english: isEn, theme, onClose, onPosted, onDataRefreshed }) {
  const lang = isEn ? 'en' : 'ar';
  const copy = TREASURY_COPY[lang];
  const correctionCopy = CORRECTION_COPY[lang];
  const cash = (amountCents) => formatMoney(amountCents / 100);
  const storeSelect = useRef(null);
  const wholeTill = useRef(null);
  const [site, setSite] = useState(initialSite);
  const [showCountSection, setShowCountSection] = useState(false);
  // The whole till is the choice the window opens on (owner, #99).
  const [mode, setMode] = useState('full');
  const [partialAmount, setPartialAmount] = useState('');
  const [actualAmount, setActualAmount] = useState('');
  const [savedCount, setSavedCount] = useState(null);
  const [note, setNote] = useState('');
  const [closeVariance, setCloseVariance] = useState(false);
  const [varianceReason, setVarianceReason] = useState('');
  const [savedAdjustment, setSavedAdjustment] = useState(null);
  const [saveState, setSaveState] = useState({ loading: false, error: '' });
  const [keys, setKeys] = useState(newWithdrawalKeys);
  const newKey = (name) => setKeys((current) => ({ ...current, [name]: newIdempotencyKey() }));

  const partial = mode === 'partial';
  const expectedCents = cents(site?.balance);
  const countIsProvided = showCountSection && actualAmount !== '';
  const countCents = countIsProvided ? cents(actualAmount) : null;
  const isCountValid = !countIsProvided || isMoneyAmount(actualAmount, { zero: true, max: LARGEST_AMOUNT });
  const diff = countIsProvided && isCountValid ? countCents - expectedCents : 0;
  const hasVariance = diff !== 0;
  const applyVariance = hasVariance && closeVariance;
  const varianceReasonMissing = applyVariance && !varianceReason.trim();
  const bookCents = applyVariance ? countCents : expectedCents;
  const physicalCents = countIsProvided && isCountValid ? countCents : expectedCents;
  const maxWithdrawable = Math.max(0, Math.min(physicalCents, bookCents));
  const withdrawalCents = partial ? cents(partialAmount) : maxWithdrawable;
  // ADR 0019 forbids silently capping a full surplus withdrawal. A zero
  // count records the audit (and optional adjustment) without a transfer.
  const countAboveLedger = !partial && diff > 0 && !applyVariance;
  const countOnly = countCents === 0 && isCountValid;
  const isAmountValid = Boolean(site) && withdrawalCents > 0 && withdrawalCents <= maxWithdrawable && !countAboveLedger && isCountValid
    && (!partial || isMoneyAmount(partialAmount));
  const blocked = !site || (!countOnly && !isAmountValid) || varianceReasonMissing;
  const transferCents = isAmountValid ? withdrawalCents : 0;
  const managementCents = cents(managementBalance);
  const cashStatus = describeCashCountStatus(site || {}, lang);
  const adjustment = site?.cash_count_status?.state === 'matched' && site.latest_count?.adjustment_reference;
  const partialInvalid = partial && partialAmount !== '' && maxWithdrawable > 0 && !isAmountValid;
  const nothingToTake = Boolean(site) && maxWithdrawable <= 0;
  const edited = [partialAmount, actualAmount, note, varianceReason].some((text) => text.trim() !== '');
  const { requestClose } = useUnsavedChanges(edited, onClose);
  const storeName = site ? <bdi>{storeDisplayName(site.store, isEn)}</bdi> : null;

  function chooseMode(next) {
    setMode(next);
    if (next === 'full') setPartialAmount('');
    newKey('withdrawal');
  }

  function changeCount(value) {
    setActualAmount(value);
    setCloseVariance(false);
    setVarianceReason('');
    setKeys(newWithdrawalKeys());
  }

  function chooseSite(siteId) {
    setSite(sites.find((candidate) => String(candidate.store.id) === siteId) ?? null);
    setPartialAmount('');
    setActualAmount('');
    setSavedCount(null);
    setSavedAdjustment(null);
    setCloseVariance(false);
    setVarianceReason('');
    setNote('');
    setSaveState({ loading: false, error: '' });
    setKeys(newWithdrawalKeys());
  }

  async function withdraw() {
    if (blocked || saveState.loading) return;
    setSaveState({ loading: true, error: '' });
    let countForWithdrawal = savedCount;
    let adjustmentForWithdrawal = savedAdjustment;
    try {
      if (countIsProvided && !countForWithdrawal) {
        const result = await createTreasuryCashCount({
          store_id: site.store.id,
          actual_amount: decimal(countCents),
          expected_balance: site.balance,
          idempotency_key: keys.count,
        });
        countForWithdrawal = result.count;
        setSavedCount(result.count);
      }

      if (applyVariance && !adjustmentForWithdrawal) {
        const result = await createTreasuryVarianceAdjustment({
          count_id: countForWithdrawal.id,
          expected_balance: site.balance,
          reason: varianceReason.trim(),
          idempotency_key: keys.adjustment,
        });
        adjustmentForWithdrawal = result.adjustment;
        setSavedAdjustment(result.adjustment);
      }

      if (countOnly) {
        onPosted(adjustmentForWithdrawal ? copy.adjustmentSuccess : copy.countOnlySuccess);
        return;
      }

      await createTreasuryWithdrawal({
        store_id: site.store.id,
        mode,
        expected_balance: adjustmentForWithdrawal ? adjustmentForWithdrawal.site_balance_after : site.balance,
        idempotency_key: keys.withdrawal,
        ...(partial ? { amount: decimal(withdrawalCents) } : {}),
        ...(countForWithdrawal ? { cash_count_id: countForWithdrawal.id } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      const told = adjustmentForWithdrawal ? copy.successWithAdjustment : copy.success;
      onPosted(nameAndMoney(storeDisplayName(site.store, isEn), (name) => told(cash(withdrawalCents), name)));
    } catch (error) {
      console.error('WithdrawalDialog.withdraw: failed to record withdrawal', { storeId: site.store.id, status: error?.status });
      const conflict = error instanceof ApiError && error.status === 409;
      const correction = applyVariance && countForWithdrawal && !adjustmentForWithdrawal ? correctionConflict(error) : null;
      let errorMessage = describeApiError(error, copy.requestError);

      if (conflict) {
        if (correction && correction !== 'stale') errorMessage = correctionCopy.conflicts[correction];
        else if (countForWithdrawal) errorMessage = copy.withdrawalStale;
        else errorMessage = countIsProvided ? copy.countStale : copy.operationStale;
        try {
          const refreshed = await fetchManagementTreasury();
          onDataRefreshed(refreshed);
          setSite(refreshed.sites.find((candidate) => candidate.store.id === site.store.id) ?? null);
        } catch (refreshError) {
          console.error('WithdrawalDialog.withdraw: failed to refresh after conflict', { status: refreshError?.status });
        }
        setSavedCount(null);
        setSavedAdjustment(null);
        setKeys(newWithdrawalKeys());
      } else if (adjustmentForWithdrawal) {
        errorMessage = `${copy.adjustmentSavedFailure} ${errorMessage}`;
      } else if (countForWithdrawal) {
        errorMessage = `${copy.countSavedFailure} ${errorMessage}`;
      }

      setSaveState({ loading: false, error: errorMessage });
    }
  }

  let confirmation = isEn ? 'Confirm withdrawal' : 'تأكيد السحب';
  if (saveState.loading) confirmation = copy.saving;
  else if (countOnly) confirmation = copy.recordCount;
  else if (isAmountValid) {
    confirmation = isEn
      ? <>Withdraw <bdi dir="ltr">{cash(transferCents)}</bdi> from {storeName}</>
      : <>تأكيد سحب <bdi dir="ltr">{cash(transferCents)}</bdi> من {storeName}</>;
  }

  return (
    <Modal
      isOpen
      onClose={saveState.loading ? undefined : requestClose}
      closeOnBackdrop={!saveState.loading}
      title={isEn ? 'Withdraw Cash from Store' : copy.withdrawalTitle}
      subtitle={isEn ? 'Instant transfer to Management Treasury.' : 'تحويل فوري إلى خزينة الإدارة.'}
      closeLabel={isEn ? 'Close popup window' : 'إغلاق النافذة المنبثقة'}
      theme={theme}
      lang={lang}
      dir={isEn ? 'ltr' : 'rtl'}
      // Never the confirm button: a second Enter on the button that opened this window must not move money.
      initialFocus={initialSite && cents(initialSite.balance) > 0 ? wholeTill : storeSelect}
      footer={sites.length ? (
        <>
          {saveState.error ? <p className={styles.wrong} role="alert">{saveState.error}</p> : null}
          {isAmountValid && !countIsProvided ? <p id="withdraw-attest" className={styles.attest}>{copy.confirm}</p> : null}
          <Button variant="ghost" onClick={requestClose} disabled={saveState.loading}>{copy.cancel}</Button>
          <Button className={styles.confirm} icon={ArrowDownToLine} loading={saveState.loading} disabled={blocked} data-testid="confirm-withdraw-btn"
            aria-describedby={isAmountValid && !countIsProvided ? 'withdraw-attest' : undefined} onClick={withdraw}>
            <span>{confirmation}</span>
          </Button>
        </>
      ) : null}
    >
      {sites.length ? (
        // Enter in a field does not withdraw. Only the button that names the store and the sum does.
        <form data-edited={edited} onSubmit={(event) => event.preventDefault()} aria-busy={saveState.loading} noValidate>
          <fieldset className={styles.form} disabled={saveState.loading}>
            <div className={c.group}>
              <label className={c.label} htmlFor="withdraw-site-select">{isEn ? 'Store' : 'المتجر'}</label>
              <select id="withdraw-site-select" ref={storeSelect} className={c.field} name="store_id" autoComplete="off" value={site?.store.id ?? ''} onChange={(event) => chooseSite(event.target.value)}>
                {site ? null : <option value="">{copy.chooseStore}</option>}
                {sites.map((entry) => (
                  <option key={entry.store.id} value={entry.store.id}>
                    {isolateText(storeDisplayName(entry.store, isEn))} ({isolateText(formatMoney(entry.balance))})
                  </option>
                ))}
              </select>
            </div>

            <table className={styles.effect} aria-live="polite">
              <thead>
                <tr>
                  <th scope="col">{isEn ? 'Cash' : 'النقد'}</th>
                  <th scope="col">{isEn ? 'Now' : 'الآن'}</th>
                  <th scope="col">{isEn ? 'After' : 'بعد السحب'}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">
                    {storeName ?? (isEn ? 'Store' : 'المتجر')}
                    {site ? <Badge variant={BADGE[cashStatus.tone]} text={adjustment ? <>{correctionCopy.closedLabel} · <bdi dir="ltr">{adjustment}</bdi></> : isolateMoney(cashStatus.pill)} /> : null}
                  </th>
                  <td><bdi dir="ltr" data-testid="withdraw-site-calculated">{site ? cash(expectedCents) : '—'}</bdi></td>
                  <td><strong><bdi dir="ltr" data-testid="withdraw-preview-site">{site ? cash(Math.max(0, physicalCents - transferCents)) : '—'}</bdi></strong></td>
                </tr>
                <tr>
                  <th scope="row">{copy.managementBalance}</th>
                  <td><bdi dir="ltr">{cash(managementCents)}</bdi></td>
                  <td><strong><bdi dir="ltr" data-testid="withdraw-preview-mgmt">{cash(managementCents + transferCents)}</bdi></strong></td>
                </tr>
              </tbody>
            </table>

            <div role="group" aria-label={isEn ? 'Withdrawal amount' : 'مقدار السحب'} className={styles.choices} data-testid="withdraw-preset-cards">
              <button type="button" ref={wholeTill} className={styles.choice} data-testid="full-reset-btn" disabled={!site || nothingToTake} aria-pressed={Boolean(site) && !partial} onClick={() => chooseMode('full')}>
                <span>{isEn ? 'Full Reset' : 'تصفير كامل'}</span>
                <small>{isEn ? 'All the cash leaves the till' : 'يخرج كل النقد من الصندوق'}</small>
              </button>
              <button type="button" className={styles.choice} disabled={!site || nothingToTake} aria-pressed={Boolean(site) && partial} onClick={() => chooseMode('partial')}>
                <span>{isEn ? 'Partial (Keep Float)' : 'سحب جزئي (مع عهدة)'}</span>
                <small>{isEn ? 'You type the sum, the rest stays in the till' : 'تكتب المبلغ، ويبقى الباقي في الصندوق'}</small>
              </button>
            </div>

            {site && partial ? (
              <div className={c.group}>
                <label className={c.label} htmlFor="withdraw-amount-input">
                  {isolateMoney(isEn ? `Amount to Withdraw (Max ${cash(maxWithdrawable)})` : `المبلغ المسحوب (الحد الأقصى ${cash(maxWithdrawable)})`)}
                </label>
                <input
                  id="withdraw-amount-input"
                  autoFocus
                  type="number"
                  name="amount"
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  min="0.01"
                  max={countOnly ? undefined : decimal(maxWithdrawable)}
                  disabled={countOnly}
                  step="0.01"
                  className={c.field}
                  aria-invalid={partialInvalid || undefined}
                  aria-describedby={partialInvalid ? 'withdraw-amount-error' : undefined}
                  value={partialAmount}
                  onChange={(event) => { setPartialAmount(event.target.value); newKey('withdrawal'); }}
                />
                {partialInvalid ? (
                  <span id="withdraw-amount-error" className={c.error} role="alert">
                    {isolateMoney(isEn
                      ? `Enter an amount between ${cash(1)} and ${cash(maxWithdrawable)}.`
                      : `أدخل مبلغاً بين ${cash(1)} و ${cash(maxWithdrawable)}.`)}
                  </span>
                ) : null}
              </div>
            ) : null}
            {nothingToTake ? (
              <p className={styles.wrong} role="alert">
                {isolateMoney(isEn ? 'Available cash is $0. Nothing to withdraw.' : 'الرصيد المتاح $0 ولا يوجد مبلغ للسحب.')}
              </p>
            ) : null}

            <div className={c.group}>
              <label className={c.label} htmlFor="withdraw-note-input">{isEn ? 'Note (Optional)' : 'ملاحظة (اختياري)'}</label>
              <input id="withdraw-note-input" type="text" dir="auto" name="note" maxLength={500} autoComplete="off" className={c.field} disabled={!site}
                placeholder=" " value={note} onChange={(event) => { setNote(event.target.value); newKey('withdrawal'); }} />
            </div>

            <button type="button" className={styles.more} data-testid="toggle-count-disclosure" aria-expanded={showCountSection} disabled={!site || Boolean(savedCount)}
              onClick={() => setShowCountSection((shown) => !shown)}>
              {showCountSection ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              <span>{copy.countSummary}</span>
            </button>

            {site && showCountSection ? (
              <div className={styles.count}>
                <div className={c.group}>
                  <label className={c.label} htmlFor="withdraw-counted-input">{isEn ? 'Actual Cash Counted in Drawer' : 'المبلغ المعدود فعلياً في الصندوق'}</label>
                  {/* Opens empty, so the calculated balance is never taken for a count (ADR 0013). */}
                  <input
                    id="withdraw-counted-input"
                    type="number"
                    min="0"
                    name="actual_amount"
                    dir="ltr"
                    inputMode="decimal"
                    autoComplete="off"
                    max={LARGEST_AMOUNT}
                    disabled={Boolean(savedCount)}
                    step="0.01"
                    className={c.field}
                    aria-invalid={!isCountValid || undefined}
                    aria-describedby={isCountValid ? undefined : 'withdraw-count-error'}
                    placeholder={isEn ? `Expected: ${cash(expectedCents)}` : `المتوقع في الدفتر: ${isolateText(cash(expectedCents))}`}
                    value={actualAmount}
                    onChange={(event) => changeCount(event.target.value)}
                  />
                  {isCountValid ? null : (
                    <span id="withdraw-count-error" className={c.error} role="alert">
                      {isEn ? 'Enter a valid non-negative cash count.' : 'أدخل مبلغاً صحيحاً (0 أو أكبر).'}
                    </span>
                  )}
                </div>

                {countIsProvided && isCountValid && diff === 0 ? (
                  <p className={styles.right} role="status">{isEn ? 'Count matches calculated balance cleanly.' : 'مطابق تماماً للرصيد المحسوب.'}</p>
                ) : null}
                {hasVariance ? (
                  <>
                    <p className={styles.wrong} role="status">
                      {isolateMoney(diff < 0
                        ? (isEn
                            ? `Shortage of ${cash(Math.abs(diff))} vs calculated (${cash(expectedCents)}). Only the cash actually received enters Management Treasury.`
                            : `فرق نقص ${cash(Math.abs(diff))} عن المحسوب (${cash(expectedCents)}). يدخل خزينة الإدارة المبلغ المستلم فعلياً فقط.`)
                        : (isEn
                            ? `Surplus of ${cash(diff)} vs calculated (${cash(expectedCents)}).`
                            : `فرق زيادة ${cash(diff)} عن المحسوب (${cash(expectedCents)}).`))}
                    </p>
                    <label className={styles.close}>
                      <input id="withdraw-close-variance" type="checkbox" name="close_variance" disabled={Boolean(savedAdjustment)} checked={closeVariance}
                        onChange={(event) => { setCloseVariance(event.target.checked); newKey('withdrawal'); }} />
                      <span>
                        {isEn ? 'Close difference on store' : 'إغلاق الفرق بتسوية رصيد المتجر'} (<bdi dir="ltr">{formatSignedMoney(diff / 100)}</bdi>)
                        <small>{isEn
                          ? 'Matches the store book balance to the actual cash, or leave unchecked to review later.'
                          : 'يطابق رصيد المتجر مع النقد الفعلي، أو اتركه غير مفعّل لمراجعته لاحقاً.'}</small>
                      </span>
                    </label>
                    {closeVariance ? (
                      <div className={c.group}>
                        <label className={c.label} htmlFor="withdraw-variance-reason">{isEn ? 'Reason for difference (Required)' : 'سبب الفرق (إلزامي)'}</label>
                        <input id="withdraw-variance-reason" type="text" name="reason" required dir="auto" maxLength={1000} autoComplete="off" disabled={Boolean(savedAdjustment)} className={c.field}
                          placeholder={isEn ? 'Brief explanation…' : 'سبب مختصر لتوثيق التسوية…'}
                          value={varianceReason} onChange={(event) => { setVarianceReason(event.target.value); newKey('adjustment'); }} />
                      </div>
                    ) : null}
                  </>
                ) : null}
                {savedCount ? <p role="status">{copy.countSaved}</p> : null}
                {varianceReasonMissing ? <p role="note">{correctionCopy.varianceReasonRequired}</p> : null}
                {hasVariance && !applyVariance ? <p role="note">{copy.discrepancy}</p> : null}
                {countAboveLedger ? <p className={styles.wrong} role="alert">{copy.countAboveBalance}</p> : null}
              </div>
            ) : null}
          </fieldset>
        </form>
      ) : <p role="alert">{copy.noSites}</p>}
    </Modal>
  );
}
