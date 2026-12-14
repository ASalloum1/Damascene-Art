// Store withdrawal and management treasury operation dialogs (#114, #115, #116). The Treasury
// Management page and the Admin home both open them, as the approved prototype does
// (prototype/treasury-withdrawal @ a4e996fd: WithdrawSiteForm, MgmtDisburseForm, MgmtFundSiteForm,
// MgmtDepositForm).
import { useRef, useState } from 'react';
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
import { VarianceClosureFields } from './TreasuryCorrections.jsx';
import { CORRECTION_COPY, correctionConflict } from './treasuryCorrectionsModel.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { SPENDING_CATEGORIES, TREASURY_COPY, operationCopy } from './treasuryCopy.js';
import { cents, decimal, money, newIdempotencyKey } from './treasuryMoney.js';
import styles from './TreasuryManagement.module.css';

function newWithdrawalKeys() {
  return { count: newIdempotencyKey(), adjustment: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
}

function modalLocale(english) {
  return { lang: english ? 'en' : 'ar', dir: english ? 'ltr' : 'rtl', closeLabel: english ? 'Close' : 'إغلاق' };
}

/**
 * Withdraws cash from a store into the management treasury, optionally with a cash count and a
 * variance adjustment. Open it with a request `{ site }`; a null site starts at the store picker.
 */
export function WithdrawalDialog({ request, sites, managementBalance, english, theme, onClose, onPosted, onDataRefreshed }) {
  const copy = TREASURY_COPY[english ? 'en' : 'ar'];
  const correctionCopy = CORRECTION_COPY[english ? 'en' : 'ar'];
  const currency = copy.currency;
  const [selectedSite, setSelectedSite] = useState(request?.site ?? null);
  const [mode, setMode] = useState('full');
  const [partialAmount, setPartialAmount] = useState('');
  const [actualAmount, setActualAmount] = useState('');
  const [savedCount, setSavedCount] = useState(null);
  const [note, setNote] = useState('');
  const [closeVariance, setCloseVariance] = useState(false);
  const [varianceReason, setVarianceReason] = useState('');
  const [savedAdjustment, setSavedAdjustment] = useState(null);
  const [saveState, setSaveState] = useState({ loading: false, error: '' });
  const idempotencyKeys = useRef(newWithdrawalKeys());

  const managementBalanceCents = cents(managementBalance);
  const expectedCents = cents(selectedSite?.balance);
  const countIsProvided = actualAmount.trim() !== '';
  const countCents = countIsProvided ? cents(actualAmount) : null;
  const partialCents = partialAmount.trim() === '' ? 0 : cents(partialAmount);
  const withdrawalCents = mode === 'full'
    ? (countCents === null ? expectedCents : countCents)
    : partialCents;
  const varianceCents = countCents === null ? 0 : countCents - expectedCents;
  const applyVariance = countCents !== null && varianceCents !== 0 && closeVariance;
  // Closing the variance first makes the counted cash the book balance available to withdraw.
  const bookCents = applyVariance ? countCents : expectedCents;
  const varianceReasonMissing = applyVariance && !varianceReason.trim();
  const remainingCents = bookCents - withdrawalCents;
  const countBelowWithdrawal = mode === 'partial' && countCents !== null && partialCents > countCents;
  const countAboveLedger = mode === 'full' && countCents !== null && countCents > expectedCents && !applyVariance;
  const countOnly = countIsProvided && countCents === 0;
  const amountInvalid = !countOnly && (withdrawalCents <= 0 || withdrawalCents > bookCents || countBelowWithdrawal || countAboveLedger);
  const withdrawalBlocked = (!countOnly && amountInvalid) || varianceReasonMissing;
  const managementAfterWithdrawalCents = managementBalanceCents + (!countOnly && !amountInvalid ? withdrawalCents : 0);

  const resetFor = (site) => {
    setSelectedSite(site);
    setMode('full');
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
    else setSelectedSite(null);
  };

  const close = () => {
    if (!saveState.loading) onClose();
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
      console.error('WithdrawalDialog.submit: failed to record withdrawal', { storeId: selectedSite.store.id, status: error?.status, message: error?.message });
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
          if (refreshedSite) setSelectedSite(refreshedSite);
        } catch (refreshError) {
          console.error('WithdrawalDialog.submit: failed to refresh after conflict', { status: refreshError?.status, message: refreshError?.message });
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
    <Modal
      isOpen={Boolean(request)}
      onClose={close}
      title={selectedSite ? <>{copy.dialogPrefix} <bdi>{storeDisplayName(selectedSite.store, english)}</bdi></> : copy.withdrawalTitle}
      theme={theme}
      {...modalLocale(english)}
      size="md"
      closeOnBackdrop={!saveState.loading}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={saveState.loading}>{copy.cancel}</Button>
          {selectedSite ? <Button type="submit" form="treasury-withdrawal-form" loading={saveState.loading} disabled={withdrawalBlocked}>{countOnly ? copy.recordCount : copy.confirm}</Button> : null}
        </>
      )}
    >
      {request ? <form id="treasury-withdrawal-form" className={styles.withdrawalForm} onSubmit={submit}>
        <label className={styles.field}>
          <span>{copy.store}</span>
          <select aria-label={copy.store} value={selectedSite?.store.id ?? ''} disabled={saveState.loading} onChange={(event) => selectSite(event.target.value)}>
            <option value="">{copy.chooseStore}</option>
            {sites.map((site) => <option dir="auto" key={site.store.id} value={site.store.id}>{storeDisplayName(site.store, english)} ({money(site.balance, currency)})</option>)}
          </select>
        </label>
        {selectedSite ? <>
          <p className={styles.currentBalance}><span>{copy.calculated}</span><strong>{money(selectedSite.balance, currency)}</strong></p>
          <fieldset className={styles.modeOptions}>
            <legend>{english ? 'Withdrawal amount' : 'مقدار السحب'}</legend>
            <label className={`${styles.modeCard} ${mode === 'full' ? styles.selectedMode : ''}`}>
              <input type="radio" name="withdrawal-mode" value="full" checked={mode === 'full'} onChange={() => { setMode('full'); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
              <span><strong>{copy.full}</strong><small>{money(selectedSite.balance, currency)}</small></span>
            </label>
            <label className={`${styles.modeCard} ${mode === 'partial' ? styles.selectedMode : ''}`}>
              <input type="radio" name="withdrawal-mode" value="partial" checked={mode === 'partial'} onChange={() => { setMode('partial'); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
              <span><strong>{copy.partial}</strong><small>{english ? 'Set an amount and leave a cash balance' : 'حدّد مبلغاً واترك عهدة في الصندوق'}</small></span>
            </label>
          </fieldset>

          {mode === 'partial' ? <label className={styles.field}>
            <span>{copy.partialAmount}</span>
            <input aria-label={copy.partialAmount} lang="en" dir="ltr" type="number" min="0.01" max={selectedSite.balance} step="0.01" inputMode="decimal" value={partialAmount} onChange={(event) => { setPartialAmount(event.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
          </label> : null}

          <details className={styles.countDetails}>
            <summary>{copy.countSummary}</summary>
            <label className={styles.field}>
              <span>{copy.actualCash}</span>
              <input aria-label={copy.actualCash} lang="en" dir="ltr" type="number" min="0" step="0.01" inputMode="decimal" value={actualAmount} disabled={Boolean(savedCount)} onChange={(event) => { setActualAmount(event.target.value); idempotencyKeys.current.count = newIdempotencyKey(); }} />
            </label>
            <p>{savedCount ? copy.countSaved : copy.countHint}</p>
            {countCents !== null ? <VarianceClosureFields
              diffCents={varianceCents}
              calculatedCents={expectedCents}
              closeVariance={closeVariance}
              onCloseVarianceChange={(checked) => { setCloseVariance(checked); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }}
              reason={varianceReason}
              onReasonChange={(value) => { setVarianceReason(value); idempotencyKeys.current.adjustment = newIdempotencyKey(); }}
              disabled={Boolean(savedAdjustment) || saveState.loading}
              copy={correctionCopy}
              currency={currency}
            /> : null}
          </details>

          <label className={styles.field}>
            <span>{copy.note}</span>
            <textarea dir="auto" aria-label={copy.note} maxLength={500} rows={1} value={note} onChange={(event) => { setNote(event.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
          </label>

          <dl className={styles.preview}>
            <div><dt>{copy.withdrawAmount}</dt><dd>{money(withdrawalCents / 100, currency)}</dd></div>
            <div><dt>{copy.remaining}</dt><dd>{money(remainingCents / 100, currency)}</dd></div>
            <div><dt>{copy.managementAfterWithdrawal}</dt><dd data-testid="management-after-withdrawal">{money(managementAfterWithdrawalCents / 100, currency)}</dd></div>
          </dl>
          {countCents !== null && countCents !== expectedCents && !applyVariance ? <p className={styles.discrepancy} role="note">{copy.discrepancy}</p> : null}
          {varianceReasonMissing ? <p className={styles.noteHint} role="note">{correctionCopy.varianceReasonRequired}</p> : null}
          {countAboveLedger ? <p className={styles.validation} role="alert">{copy.countAboveBalance}</p> : null}
          {countBelowWithdrawal ? <p className={styles.validation} role="alert">{copy.partialCountError}</p> : null}
          {withdrawalCents <= 0 ? <p className={styles.validation} role="alert">{copy.noPositiveCash}</p> : null}
          {withdrawalCents > bookCents && !countAboveLedger ? <p className={styles.validation} role="alert">{copy.amountExceeds}</p> : null}
          {saveState.error ? <p className={styles.validation} role="alert">{saveState.error}</p> : null}
        </> : null}
      </form> : null}
    </Modal>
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
  const currency = copy.currency;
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
  const exceedsBalance = ['spending', 'funding'].includes(operation?.type) && amountCents > managementCents;
  const invalid = !operation
    || amountCents <= 0
    || (operation.type === 'funding' && !operation.site)
    || (noteRequired && !draft.note.trim())
    || exceedsBalance;

  const selectFundingSite = (siteId) => {
    const site = sites.find((candidate) => String(candidate.store.id) === siteId) || null;
    setOperation((current) => ({ ...current, site, siteBalance: site?.balance ?? null }));
    setDraft((current) => ({ ...current, amount: '', note: '' }));
    key.current = newIdempotencyKey();
  };

  const close = () => {
    if (!state.loading) onClose();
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
      onClose={close}
      title={text ? (operation.type === 'funding' && operation.site ? <>{text.title}: <bdi>{storeDisplayName(operation.site.store, english)}</bdi></> : text.title) : ''}
      theme={theme}
      {...modalLocale(english)}
      size="md"
      closeOnBackdrop={!state.loading}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={state.loading}>{copy.cancelOperation}</Button>
          <Button type="submit" form="management-treasury-operation-form" loading={state.loading} disabled={invalid}>{text?.confirm}</Button>
        </>
      )}
    >
      {operation ? <form id="management-treasury-operation-form" className={styles.operationForm} onSubmit={submit}>
        <p className={styles.currentBalance}><span>{copy.managementBalance}</span><strong>{money(operation.managementBalance, currency)}</strong></p>
        {operation.type === 'funding' ? <>
          <label className={styles.field}>
            <span>{copy.store}</span>
            <select aria-label={copy.store} value={operation.site?.store.id ?? ''} onChange={(event) => selectFundingSite(event.target.value)}>
              <option value="">{copy.chooseStore}</option>
              {sites.map((site) => <option dir="auto" key={site.store.id} value={site.store.id}>{storeDisplayName(site.store, english)} ({money(site.balance, currency)})</option>)}
            </select>
          </label>
          {operation.site ? <p className={styles.currentBalance}><span>{copy.balance}: <bdi>{storeDisplayName(operation.site.store, english)}</bdi></span><strong>{money(operation.siteBalance, currency)}</strong></p> : null}
        </> : null}

        {operation.type === 'spending' ? <label className={styles.field}>
          <span>{copy.category}</span>
          <select aria-label={copy.category} value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}>
            {SPENDING_CATEGORIES.map((category) => <option key={category} value={category}>{copy.categories[category]}</option>)}
          </select>
        </label> : null}

        <label className={styles.field}>
          <span>{copy.operationAmount}</span>
          <input aria-label={copy.operationAmount} lang="en" dir="ltr" type="number" min="0.01" max="999999999999.99" step="0.01" inputMode="decimal" value={draft.amount} onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))} />
        </label>

        <label className={styles.field}>
          <span>{text.note}</span>
          <textarea
            dir="auto"
            aria-label={text.note}
            maxLength={500}
            rows={2}
            required={noteRequired}
            value={draft.note}
            onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
          />
        </label>

        <dl className={styles.preview}>
          <div><dt>{copy.operationAmount}</dt><dd>{money(amountCents / 100, currency)}</dd></div>
          {operation.type !== 'deposit' ? <div><dt>{copy.managementAfterOperation}</dt><dd>{money((managementCents - amountCents) / 100, currency)}</dd></div> : null}
        </dl>
        {draft.amount && amountCents <= 0 ? <p className={styles.validation} role="alert">{copy.amountMustBePositive}</p> : null}
        {exceedsBalance ? <p className={styles.validation} role="alert">{copy.operationOverBalance}</p> : null}
        {noteRequired && !draft.note.trim() ? <p className={styles.noteHint} role="note">{text.noteRequired}</p> : null}
        {state.error ? <p className={styles.validation} role="alert">{state.error}</p> : null}
      </form> : null}
    </Modal>
  );
}
