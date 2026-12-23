// Store withdrawal and management treasury operation dialogs (#114, #115, #116). The Treasury
// Management page and the Admin home both open them, as the approved prototype does
// (prototype/treasury-withdrawal @ a4e996fd: WithdrawSiteForm, MgmtDisburseForm, MgmtFundSiteForm,
// MgmtDepositForm).
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, ChevronUp } from 'lucide-react';
import StaffDialogClose from '../../../../shared/StaffDialogClose.jsx';
import {
  ApiError,
  createManagementDeposit,
  createManagementSpending,
  createStoreTreasuryFunding,
  createTreasuryCashCount,
  createTreasuryVarianceAdjustment,
  createTreasuryWithdrawal,
  describeApiError,
  fetchManagementTreasury,
} from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { describeCashCountStatus, formatMoney, formatSignedMoney, resolveEffectiveTheme } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { isolateText } from '../../../../shared/textDirection.js';
import { isolateMoney } from '../../../../shared/inlineValue.jsx';
import { isMoneyAmount, moneyAmountMessage } from '../../../../shared/moneyAmount.mjs';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import wb from '../../../../shared/DailyWorkbench.module.css';
import withdraw from './WithdrawalDialog.module.css';
import { CORRECTION_COPY, correctionConflict } from './treasuryCorrectionsModel.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { SPENDING_CATEGORIES, TREASURY_COPY, operationCopy } from './treasuryCopy.js';
import { cents, decimal, money, newIdempotencyKey } from './treasuryMoney.js';
import styles from './TreasuryManagement.module.css';

// The largest amount the treasury requests accept.
const LARGEST_AMOUNT = 999999999999.99;

function newWithdrawalKeys() {
  return { count: newIdempotencyKey(), adjustment: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
}

function modalLocale(english) {
  return { lang: english ? 'en' : 'ar', dir: english ? 'ltr' : 'rtl', closeLabel: english ? 'Close' : 'إغلاق' };
}

// R-TRS a4e996fd, WithdrawSiteForm. Freeze the chosen ledger snapshot until a
// deliberate store change or conflict refresh so an open draft cannot change source.
export function WithdrawalDialog({ request, sites, ...props }) {
  if (!request) return null;
  const initialSite = request.site ?? sites.find((site) => cents(site.balance) > 0) ?? sites[0];
  return <WithdrawSiteForm initialSite={initialSite} sites={sites} {...props} />;
}

function WithdrawSiteForm({ initialSite, sites, managementBalance, english: isEn, theme, onClose, onPosted, onDataRefreshed }) {
  const lang = isEn ? 'en' : 'ar';
  const copy = TREASURY_COPY[lang];
  const correctionCopy = CORRECTION_COPY[lang];
  const cash = (amountCents) => formatMoney(amountCents / 100);
  const dialogRef = useRef(null);
  const [selectedSite, setSelectedSite] = useState(initialSite);
  const [showCountSection, setShowCountSection] = useState(false);
  const [mode, setMode] = useState('full');
  const [partialAmount, setPartialAmount] = useState('');
  const [actualAmount, setActualAmount] = useState('');
  const [savedCount, setSavedCount] = useState(null);
  const [note, setNote] = useState('');
  const [closeVariance, setCloseVariance] = useState(false);
  const [varianceReason, setVarianceReason] = useState('');
  const [savedAdjustment, setSavedAdjustment] = useState(null);
  const [saveState, setSaveState] = useState({ loading: false, error: '' });
  const idempotencyKeys = useRef(null);
  if (idempotencyKeys.current === null) {
    idempotencyKeys.current = newWithdrawalKeys();
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  const expectedCents = cents(selectedSite?.balance);
  const countIsProvided = showCountSection && actualAmount !== '';
  const countCents = countIsProvided ? cents(actualAmount) : null;
  const isCountValid = !countIsProvided || (Number(actualAmount) >= 0 && Number(actualAmount) <= LARGEST_AMOUNT
    && Number(actualAmount) === countCents / 100);
  const diff = countIsProvided && isCountValid ? countCents - expectedCents : 0;
  const hasVariance = diff !== 0;
  const applyVariance = hasVariance && closeVariance;
  const varianceReasonMissing = applyVariance && !varianceReason.trim();
  const bookCents = applyVariance ? countCents : expectedCents;
  const physicalCents = countIsProvided && isCountValid ? countCents : expectedCents;
  const maxWithdrawable = Math.max(0, Math.min(physicalCents, bookCents));
  const partialCents = cents(partialAmount);
  const withdrawalCents = mode === 'full' ? maxWithdrawable : partialCents;
  // ADR 0019 forbids silently capping a full surplus withdrawal. A zero
  // count records the audit (and optional adjustment) without a transfer.
  const countAboveLedger = mode === 'full' && diff > 0 && !applyVariance;
  const countOnly = countCents === 0 && isCountValid;
  const isAmountValid = withdrawalCents > 0 && withdrawalCents <= maxWithdrawable && !countAboveLedger && isCountValid
    && (mode === 'full' || Number(partialAmount) === partialCents / 100);
  const withdrawalBlocked = (!countOnly && !isAmountValid) || varianceReasonMissing;
  const transferCents = isAmountValid ? withdrawalCents : 0;
  const remainingFloat = Math.max(0, physicalCents - transferCents);
  const managementAfterWithdrawalCents = cents(managementBalance) + transferCents;
  const cashStatus = describeCashCountStatus(selectedSite || {}, lang);
  const adjustment = selectedSite?.cash_count_status?.state === 'matched' && selectedSite.latest_count?.adjustment_reference;
  const tone = { success: wb.pillSuccess, warning: wb.pillWarning, danger: wb.pillDanger }[cashStatus.tone] ?? wb.pillNeutral;
  const warning = `${wb.varianceNotice} ${wb.varianceDiff}`;
  const confirmation = isAmountValid
    ? isolateMoney(isEn ? `Withdraw ${cash(transferCents)}` : `تأكيد سحب ${cash(transferCents)}`)
    : (isEn ? 'Confirm Withdrawal' : 'تأكيد السحب');
  const partialInvalid = mode === 'partial' && partialAmount !== '' && maxWithdrawable > 0 && !isAmountValid;
  const edited = [partialAmount, actualAmount, note, varianceReason].some((text) => text.trim() !== '');
  const { requestClose } = useUnsavedChanges(edited, onClose);

  function chooseMode(nextMode) {
    setMode(nextMode);
    if (nextMode === 'full') setPartialAmount('');
    idempotencyKeys.current.withdrawal = newIdempotencyKey();
  }

  function changeCount(value) {
    setActualAmount(value);
    setCloseVariance(false);
    setVarianceReason('');
    idempotencyKeys.current = newWithdrawalKeys();
  }

  const resetFor = (site) => {
    setSelectedSite(site);
    setPartialAmount('');
    setActualAmount('');
    setSavedCount(null);
    setSavedAdjustment(null);
    setCloseVariance(false);
    setVarianceReason('');
    setNote('');
    setSaveState({ loading: false, error: '' });
    idempotencyKeys.current = newWithdrawalKeys();
  };

  const selectSite = (siteId) => {
    const site = sites.find((candidate) => String(candidate.store.id) === siteId);
    if (site) resetFor(site);
  };

  const close = () => {
    if (!saveState.loading) requestClose();
  };

  const finish = (message) => {
    setSaveState({ loading: false, error: '' });
    setSelectedSite(null);
    onPosted(message);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!selectedSite || withdrawalBlocked || saveState.loading) return;
    setSaveState({ loading: true, error: '' });
    let countForWithdrawal = savedCount;
    let adjustmentForWithdrawal = savedAdjustment;
    try {
      if (countIsProvided && !countForWithdrawal) {
        const result = await createTreasuryCashCount({
          store_id: selectedSite.store.id,
          actual_amount: decimal(countCents),
          expected_balance: selectedSite.balance,
          idempotency_key: idempotencyKeys.current.count,
        });
        countForWithdrawal = result.count;
        setSavedCount(result.count);
      }

      if (applyVariance && !adjustmentForWithdrawal) {
        const result = await createTreasuryVarianceAdjustment({
          count_id: countForWithdrawal.id,
          expected_balance: selectedSite.balance,
          reason: varianceReason.trim(),
          idempotency_key: idempotencyKeys.current.adjustment,
        });
        adjustmentForWithdrawal = result.adjustment;
        setSavedAdjustment(result.adjustment);
      }

      if (countOnly) {
        finish(adjustmentForWithdrawal ? copy.adjustmentSuccess : copy.countOnlySuccess);
        return;
      }

      await createTreasuryWithdrawal({
        store_id: selectedSite.store.id,
        mode,
        expected_balance: adjustmentForWithdrawal ? adjustmentForWithdrawal.site_balance_after : selectedSite.balance,
        idempotency_key: idempotencyKeys.current.withdrawal,
        ...(mode === 'partial' ? { amount: decimal(partialCents) } : {}),
        ...(countForWithdrawal ? { cash_count_id: countForWithdrawal.id } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      finish(adjustmentForWithdrawal ? copy.successWithAdjustment : copy.success);
    } catch (error) {
      console.error('WithdrawalDialog.submit: failed to record withdrawal', { storeId: selectedSite.store.id, status: error?.status });
      const conflict = error instanceof ApiError && error.status === 409;
      const correction = applyVariance && countForWithdrawal && !adjustmentForWithdrawal ? correctionConflict(error) : null;
      let errorMessage = conflict
        ? (correction && correction !== 'stale' ? correctionCopy.conflicts[correction] : (countForWithdrawal ? copy.withdrawalStale : copy.countStale))
        : describeApiError(error, copy.requestError);

      if (conflict) {
        try {
          const refreshed = await fetchManagementTreasury();
          onDataRefreshed(refreshed);
          const refreshedSite = refreshed.sites.find((site) => site.store.id === selectedSite.store.id);
          setSelectedSite(refreshedSite ?? null);
        } catch (refreshError) {
          console.error('WithdrawalDialog.submit: failed to refresh after conflict', { status: refreshError?.status });
        }
        setSavedCount(null);
        setSavedAdjustment(null);
        idempotencyKeys.current = newWithdrawalKeys();
      } else if (adjustmentForWithdrawal) {
        errorMessage = `${copy.adjustmentSavedFailure} ${errorMessage}`;
      } else if (countForWithdrawal) {
        errorMessage = `${copy.countSavedFailure} ${errorMessage}`;
      }

      setSaveState({ loading: false, error: errorMessage });
    }
  };

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="withdraw-title"
      aria-describedby="withdraw-subtitle"
      className={`${wb.workbench} ${wb.modal} ${wb.modalCompact} ${withdraw.withdrawal}`}
      data-staff-popup=""
      lang={lang}
      dir={isEn ? 'ltr' : 'rtl'}
      data-theme={resolveEffectiveTheme(theme, window.matchMedia('(prefers-color-scheme: dark)').matches)}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
    >
      <div className={wb.modalHead} data-staff-dialog-header="accent">
        <div>
          <h2 id="withdraw-title" className={wb.modalTitle}>{isEn ? 'Withdraw Cash from Store' : copy.withdrawalTitle}</h2>
          <p id="withdraw-subtitle" className={wb.modalSub}>
            {isEn ? 'Instant transfer to Management Treasury.' : 'تحويل فوري إلى خزينة الإدارة.'}
          </p>
        </div>
        <StaffDialogClose label={isEn ? 'Close popup window' : 'إغلاق النافذة المنبثقة'} onClose={close} disabled={saveState.loading} />
      </div>
      <div className={wb.modalBody} data-testid="popup-modal-body">
        {selectedSite ? (
          <form id="treasury-withdrawal-form" data-edited={edited} onSubmit={submit} aria-busy={saveState.loading} noValidate>
            <fieldset className={withdraw.form} disabled={saveState.loading}>
              <div className={wb.field}>
                <label htmlFor="withdraw-site-select">{isEn ? 'Store / Branch' : 'المتجر / الفرع'}</label>
                <div className={wb.selectWrap}>
                  <select
                    id="withdraw-site-select"
                    className={wb.selectInput}
                    name="store_id"
                    autoComplete="off"
                    value={selectedSite.store.id}
                    onChange={(e) => selectSite(e.target.value)}
                  >
                    {sites.map((s) => (
                      <option key={s.store.id} value={s.store.id}>
                        {isolateText(storeDisplayName(s.store, isEn))} ({isolateText(formatMoney(s.balance))})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} className={wb.selectChevron} aria-hidden="true" />
                </div>
              </div>

              <div className={withdraw.balanceStrip}>
                <div>
                  <div className={withdraw.balanceLabel}>
                    {isEn ? 'Cash Available in Store' : 'النقد المتاح في المتجر'}
                  </div>
                  <strong className={withdraw.balanceStripNum} data-testid="withdraw-site-calculated">
                    <bdi dir="ltr">{cash(expectedCents)}</bdi>
                  </strong>
                </div>
                <span className={`${wb.pill} ${tone}`}>{adjustment ? <>{correctionCopy.closedLabel} · <bdi dir="ltr">{adjustment}</bdi></> : isolateMoney(cashStatus.pill)}</span>
              </div>

              <div role="group" aria-label={isEn ? 'Withdrawal amount' : 'مقدار السحب'} className={withdraw.presetModeGrid} data-testid="withdraw-preset-cards">
                <button
                  type="button"
                  className={`${withdraw.presetModeCard} ${mode === 'full' ? withdraw.presetModeCardActive : ''}`}
                  data-testid="full-reset-btn"
                  disabled={maxWithdrawable <= 0}
                  aria-pressed={mode === 'full'}
                  onClick={() => chooseMode('full')}
                >
                  <span className={withdraw.presetModeTitle}>{isEn ? 'Full Reset' : 'تصفير كامل'}</span>
                  <span className={withdraw.presetModeSub}>
                    {isolateMoney(isEn ? `Withdraw all (${cash(maxWithdrawable)})` : `سحب الكامل (${cash(maxWithdrawable)})`)}
                  </span>
                </button>

                <button
                  type="button"
                  className={`${withdraw.presetModeCard} ${mode === 'partial' ? withdraw.presetModeCardActive : ''}`}
                  disabled={maxWithdrawable <= 0}
                  aria-pressed={mode === 'partial'}
                  onClick={() => chooseMode('partial')}
                >
                  <span className={withdraw.presetModeTitle}>{isEn ? 'Partial (Keep Float)' : 'سحب جزئي (مع عهدة)'}</span>
                  <span className={withdraw.presetModeSub}>
                    {isEn ? 'Enter amount to withdraw' : 'إبقاء عهدة في الصندوق'}
                  </span>
                </button>
              </div>

              {mode === 'partial' ? (
                <div className={wb.field}>
                  <label htmlFor="withdraw-amount-input">
                    {isolateMoney(isEn ? `Amount to Withdraw (Max ${cash(maxWithdrawable)})` : `المبلغ المسحوب (الحد الأقصى ${cash(maxWithdrawable)})`)}
                  </label>
                  <input
                    id="withdraw-amount-input"
                    type="number"
                    name="amount"
                    dir="ltr"
                    inputMode="decimal"
                    autoComplete="off"
                    min="0.01"
                    max={countOnly ? undefined : decimal(maxWithdrawable)}
                    disabled={countOnly}
                    step="0.01"
                    className={wb.input}
                    aria-invalid={partialInvalid || undefined}
                    aria-describedby={partialInvalid ? 'withdraw-amount-error' : undefined}
                    value={partialAmount}
                    onChange={(e) => { setPartialAmount(e.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }}
                  />
                </div>
              ) : null}

              {maxWithdrawable <= 0 ? (
                <div className={warning} role="alert">
                  {isEn ? 'Available cash is $0. Nothing to withdraw.' : 'الرصيد المتاح $0 ولا يوجد مبلغ للسحب.'}
                </div>
              ) : partialInvalid ? (
                <div id="withdraw-amount-error" className={warning} role="alert">
                  {isolateMoney(isEn
                    ? `Enter an amount between ${cash(1)} and ${cash(maxWithdrawable)}.`
                    : `أدخل مبلغاً بين ${cash(1)} و ${cash(maxWithdrawable)}.`)}
                </div>
              ) : null}

              <div className={wb.field}>
                <label htmlFor="withdraw-note-input">{isEn ? 'Note (Optional)' : 'ملاحظة (اختياري)'}</label>
                <input
                  id="withdraw-note-input"
                  type="text"
                  dir="auto"
                  name="note"
                  maxLength={500}
                  autoComplete="off"
                  className={wb.input}
                  placeholder={isEn ? 'Optional note' : 'ملاحظة اختيارية'}
                  value={note}
                  onChange={(e) => { setNote(e.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }}
                />
              </div>

              <button
                type="button"
                className={withdraw.disclosureLink}
                data-testid="toggle-count-disclosure"
                aria-expanded={showCountSection}
                disabled={Boolean(savedCount)}
                onClick={() => setShowCountSection((s) => !s)}
              >
                {showCountSection ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                <span>{copy.countSummary}</span>
              </button>

              {showCountSection ? (
                <div className={withdraw.disclosureBox}>
                  <div className={wb.field}>
                    <label htmlFor="withdraw-counted-input">
                      {isEn ? 'Actual Cash Counted in Drawer' : 'المبلغ المعدود فعلياً في الصندوق'}
                    </label>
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
                      className={wb.input}
                      aria-invalid={!isCountValid || undefined}
                      aria-describedby={isCountValid ? undefined : 'withdraw-count-error'}
                      placeholder={isEn ? `Expected: ${cash(expectedCents)}` : `المتوقع في الدفتر: ${isolateText(cash(expectedCents))}`}
                      value={actualAmount}
                      onChange={(e) => changeCount(e.target.value)}
                    />
                  </div>

                  {countIsProvided && !isCountValid ? (
                    <div id="withdraw-count-error" className={`${wb.varianceNotice} ${wb.varianceDiff}`} role="alert">
                      {isEn ? 'Enter a valid non-negative cash count.' : 'أدخل مبلغاً صحيحاً (0 أو أكبر).'}
                    </div>
                  ) : countIsProvided && diff === 0 ? (
                    <div className={`${wb.varianceNotice} ${wb.varianceMatch}`} role="status">
                      {isEn ? 'Count matches calculated balance cleanly.' : 'مطابق تماماً للرصيد المحسوب.'}
                    </div>
                  ) : hasVariance ? (
                    <div className={withdraw.varianceFields}>
                      <div className={`${wb.varianceNotice} ${wb.varianceDiff}`} role="status">
                        {diff < 0
                          ? (isEn
                              ? `Shortage of ${cash(Math.abs(diff))} vs calculated (${cash(expectedCents)}). Only the cash actually received enters Management Treasury.`
                              : isolateMoney(`فرق نقص ${cash(Math.abs(diff))} عن المحسوب (${cash(expectedCents)}). يدخل خزينة الإدارة المبلغ المستلم فعلياً فقط.`))
                          : (isEn
                              ? `Surplus of ${cash(diff)} vs calculated (${cash(expectedCents)}).`
                              : isolateMoney(`فرق زيادة ${cash(diff)} عن المحسوب (${cash(expectedCents)}).`))}
                      </div>

                      <label className={withdraw.checkboxRow}>
                        <input
                          id="withdraw-close-variance"
                          type="checkbox"
                          name="close_variance"
                          disabled={Boolean(savedAdjustment)}
                          className={withdraw.checkboxInput}
                          checked={closeVariance}
                          onChange={(e) => { setCloseVariance(e.target.checked); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }}
                        />
                        <span className={withdraw.checkboxCopy}>
                          <span className={withdraw.checkboxTitle}>
                            {isEn
                              ? `Close difference on store (${formatSignedMoney(diff / 100)})`
                              : <>إغلاق الفرق بتسوية رصيد المتجر (<bdi dir="ltr">{formatSignedMoney(diff / 100)}</bdi>)</>}
                          </span>
                          <span className={withdraw.checkboxHint}>
                            {isEn
                              ? 'Matches the store book balance to the actual cash, or leave unchecked to review later.'
                              : 'يطابق رصيد المتجر مع النقد الفعلي، أو اتركه غير مفعّل لمراجعته لاحقاً.'}
                          </span>
                        </span>
                      </label>

                      {closeVariance ? (
                        <div className={wb.field}>
                          <label htmlFor="withdraw-variance-reason">
                            {isEn ? 'Reason for difference (Required)' : 'سبب الفرق (إلزامي)'}
                          </label>
                          <input
                            id="withdraw-variance-reason"
                            type="text"
                            name="reason"
                            required
                            dir="auto"
                            maxLength={1000}
                            autoComplete="off"
                            disabled={Boolean(savedAdjustment)}
                            className={wb.input}
                            placeholder={isEn ? 'Brief explanation…' : 'سبب مختصر لتوثيق التسوية…'}
                            value={varianceReason}
                            onChange={(e) => { setVarianceReason(e.target.value); idempotencyKeys.current.adjustment = newIdempotencyKey(); }}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {savedCount ? <p role="status">{copy.countSaved}</p> : null}
                  {varianceReasonMissing ? <p className={wb.varianceNotice} role="note">{correctionCopy.varianceReasonRequired}</p> : null}
                  {hasVariance && !applyVariance ? <p className={wb.varianceNotice} role="note">{copy.discrepancy}</p> : null}
                  {countAboveLedger ? <p className={warning} role="alert">{copy.countAboveBalance}</p> : null}
                </div>
              ) : null}

              {saveState.error ? <p className={warning} role="alert">{saveState.error}</p> : null}
              <div className={withdraw.footer} data-staff-dialog-footer="">
                <button
                  type="submit"
                  className={wb.primaryBtn}
                  data-testid="confirm-withdraw-btn"
                  disabled={withdrawalBlocked || saveState.loading}
                  title={isAmountValid ? copy.confirm : undefined}
                >
                  <ArrowDownToLine size={16} aria-hidden="true" />
                  <span>
                    {saveState.loading ? copy.saving : countOnly ? copy.recordCount : confirmation}
                    {isAmountValid && !countIsProvided && !saveState.loading ? ` · ${copy.confirm}` : null}
                  </span>
                </button>

                <div className={withdraw.oneLineSummary} aria-live="polite">
                  <span>
                    {isEn ? 'Remaining in store:' : 'المتبقي بالمتجر:'}{' '}
                    <strong data-testid="withdraw-preview-site">{cash(remainingFloat)}</strong>
                  </span>
                  <span>
                    {isEn ? 'Management Treasury:' : 'خزينة الإدارة:'}{' '}
                    <strong className={wb.amountIn} data-testid="withdraw-preview-mgmt">
                      {cash(managementAfterWithdrawalCents)}
                    </strong>
                  </span>
                </div>
              </div>
            </fieldset>
          </form>
        ) : <p role="alert">{copy.noSites}</p>}
      </div>
    </dialog>
  );
}

/**
 * Records management treasury spending, a direct deposit, or store funding. Open it with a
 * request `{ type, site }`. The balances it shows and sends as expected are the latest the page has:
 * opened while the page is still reloading (for example right after a deposit), it takes the
 * reloaded balances when they land instead of keeping the ones from before (#243, #165 review).
 */
export function ManagementOperationDialog({ request, sites, managementBalance, english, theme, onClose, onPosted, onDataRefreshed }) {
  const copy = TREASURY_COPY[english ? 'en' : 'ar'];
  const [operation, setOperation] = useState(() => (request ? {
    type: request.type,
    site: request.site ?? null,
    managementBalance: managementBalance ?? '0.00',
    siteBalance: request.site?.balance ?? null,
  } : null));
  const [draft, setDraft] = useState({ amount: '', category: 'salaries', note: '' });
  const [state, setState] = useState({ loading: false, error: '' });
  const key = useRef(newIdempotencyKey());
  // Adjusting state while rendering when a prop changes (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  const [seen, setSeen] = useState({ managementBalance, sites });
  if (seen.managementBalance !== managementBalance || seen.sites !== sites) {
    setSeen({ managementBalance, sites });
    setOperation((current) => {
      if (!current) return current;
      const site = current.site ? sites.find((candidate) => candidate.store.id === current.site.store.id) ?? current.site : null;
      return { ...current, site, managementBalance: managementBalance ?? '0.00', siteBalance: site ? site.balance ?? current.siteBalance : current.siteBalance };
    });
  }

  const text = operation ? operationCopy(copy, operation.type) : null;
  const amountCents = cents(draft.amount);
  const noteRequired = operation?.type === 'deposit' || (operation?.type === 'spending' && draft.category === 'other');
  const managementCents = cents(operation?.managementBalance);
  const amountInvalid = draft.amount !== '' && !isMoneyAmount(draft.amount, { max: LARGEST_AMOUNT });
  const exceedsBalance = !amountInvalid && ['spending', 'funding'].includes(operation?.type) && amountCents > managementCents;
  const invalid = !operation
    || amountInvalid
    || amountCents <= 0
    || (operation.type === 'funding' && !operation.site)
    || (noteRequired && !draft.note.trim())
    || exceedsBalance;
  const edited = draft.amount !== '' || draft.note.trim() !== '';
  const { asking, requestClose } = useUnsavedChanges(edited, onClose);

  const selectFundingSite = (siteId) => {
    const site = sites.find((candidate) => String(candidate.store.id) === siteId) || null;
    setOperation((current) => ({ ...current, site, siteBalance: site?.balance ?? null }));
    setDraft((current) => ({ ...current, amount: '', note: '' }));
    key.current = newIdempotencyKey();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (invalid || state.loading) return;
    setState({ loading: true, error: '' });
    const amount = decimal(amountCents);
    const cleanNote = draft.note.trim();
    try {
      if (operation.type === 'spending') {
        await createManagementSpending({
          amount,
          category: draft.category,
          expected_balance: operation.managementBalance,
          idempotency_key: key.current,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
      } else if (operation.type === 'deposit') {
        await createManagementDeposit({
          amount,
          expected_balance: operation.managementBalance,
          note: cleanNote,
          idempotency_key: key.current,
        });
      } else {
        await createStoreTreasuryFunding({
          store_id: operation.site.store.id,
          amount,
          management_expected_balance: operation.managementBalance,
          store_expected_balance: operation.siteBalance,
          idempotency_key: key.current,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
      }
      setState({ loading: false, error: '' });
      onPosted(text.success);
    } catch (error) {
      console.error('ManagementOperationDialog.submit: failed to record management treasury movement', { type: operation.type, status: error?.status, message: error?.message });
      let message = describeApiError(error, copy.operationError);
      if (error instanceof ApiError && error.status === 409) {
        message = copy.operationStale;
        key.current = newIdempotencyKey();
        try {
          const refreshed = await fetchManagementTreasury();
          onDataRefreshed(refreshed);
          setOperation((current) => ({
            ...current,
            managementBalance: refreshed.management.balance,
            siteBalance: current.site ? refreshed.sites.find((site) => site.store.id === current.site.store.id)?.balance ?? current.siteBalance : current.siteBalance,
          }));
        } catch (refreshError) {
          console.error('ManagementOperationDialog.submit: failed to refresh after conflict', { status: refreshError?.status, message: refreshError?.message });
        }
      }
      setState({ loading: false, error: message });
    }
  };

  return (
    <Modal
      isOpen={Boolean(operation)}
      suspended={asking}
      onClose={state.loading ? undefined : requestClose}
      title={text ? (operation.type === 'funding' && operation.site ? <>{text.title}: <bdi>{storeDisplayName(operation.site.store, english)}</bdi></> : text.title) : ''}
      theme={theme}
      {...modalLocale(english)}
      size="md"
      closeOnBackdrop={!state.loading}
      footer={(
        <>
          <Button variant="ghost" onClick={requestClose} disabled={state.loading}>{copy.cancelOperation}</Button>
          <Button type="submit" form="management-treasury-operation-form" loading={state.loading} disabled={invalid}>{text?.confirm}</Button>
        </>
      )}
    >
      {operation ? <form id="management-treasury-operation-form" data-edited={edited} className={styles.operationForm} onSubmit={submit} noValidate>
        <p className={styles.currentBalance}><span>{copy.managementBalance}</span><strong><bdi dir="ltr">{money(operation.managementBalance)}</bdi></strong></p>
        {operation.type === 'funding' ? <>
          <label className={styles.field}>
            <span>{copy.store}</span>
            <select aria-label={copy.store} value={operation.site?.store.id ?? ''} onChange={(event) => selectFundingSite(event.target.value)}>
              <option value="">{copy.chooseStore}</option>
              {sites.map((site) => <option key={site.store.id} value={site.store.id}>{storeDisplayName(site.store, english)} ({isolateText(money(site.balance))})</option>)}
            </select>
          </label>
          {operation.site ? <p className={styles.currentBalance}><span>{copy.balance}: <bdi>{storeDisplayName(operation.site.store, english)}</bdi></span><strong><bdi dir="ltr">{money(operation.siteBalance)}</bdi></strong></p> : null}
        </> : null}

        {operation.type === 'spending' ? <label className={styles.field}>
          <span>{copy.category}</span>
          <select aria-label={copy.category} value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}>
            {SPENDING_CATEGORIES.map((category) => <option key={category} value={category}>{copy.categories[category]}</option>)}
          </select>
        </label> : null}

        <label className={styles.field}>
          <span>{copy.operationAmount}</span>
          <input aria-label={copy.operationAmount} lang="en" dir="ltr" type="number" min="0.01" max={LARGEST_AMOUNT} step="0.01" inputMode="decimal" aria-invalid={amountInvalid || exceedsBalance || undefined} aria-describedby={amountInvalid || exceedsBalance ? 'treasury-operation-amount-error' : undefined} value={draft.amount} onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))} />
        </label>

        <label className={styles.field}>
          <span>{text.note}</span>
          <textarea
            dir="auto"
            aria-label={text.note}
            maxLength={500}
            rows={2}
            required={noteRequired}
            aria-describedby={noteRequired && !draft.note.trim() ? 'treasury-operation-note-hint' : undefined}
            value={draft.note}
            onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
          />
        </label>

        <dl className={styles.preview}>
          <div><dt>{copy.operationAmount}</dt><dd>{money(amountCents / 100)}</dd></div>
          {operation.type !== 'deposit' ? <div><dt>{copy.managementAfterOperation}</dt><dd><bdi dir="ltr">{money((managementCents - amountCents) / 100)}</bdi></dd></div> : null}
        </dl>
        {amountInvalid ? <p id="treasury-operation-amount-error" className={styles.validation} role="alert">{isolateMoney(moneyAmountMessage(english, amountCents > LARGEST_AMOUNT * 100 ? { max: LARGEST_AMOUNT } : undefined))}</p> : null}
        {exceedsBalance ? <p id="treasury-operation-amount-error" className={styles.validation} role="alert">{copy.operationOverBalance}</p> : null}
        {noteRequired && !draft.note.trim() ? <p id="treasury-operation-note-hint" className={styles.noteHint} role="note">{text.noteRequired}</p> : null}
        {state.error ? <p className={styles.validation} role="alert">{state.error}</p> : null}
      </form> : null}
    </Modal>
  );
}
