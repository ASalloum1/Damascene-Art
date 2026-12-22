// Ticket #116: variance adjustment and movement reversal on the Treasury Management page.
// Ported from the approved prototype (prototype/treasury-withdrawal @ a4e996fd): the withdrawal
// modal's count/variance section, ReverseMovementForm and the ledger's reverse action. The store
// statement ("كشف") is the shared workbench site audit popup.
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { inlineValue, isolateMoney } from '../../../../shared/inlineValue.jsx';
import { useRef, useState } from 'react';
import { Scale, Undo2 } from 'lucide-react';
import { createTreasuryReversal, createTreasuryVarianceAdjustment, describeApiError } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { managementMovementMeta, treasuryMovementLabel } from '../../../../shared/treasuryMovementLabels.mjs';
import { cents, formatDateTime, money, newIdempotencyKey, signedMoneyCents } from './treasuryMoney.js';
import { CORRECTION_COPY, correctionConflict } from './treasuryCorrectionsModel.js';
import styles from './TreasuryManagement.module.css';

const TONE_CLASSES = { gold: 'pillGold', info: 'pillInfo', warning: 'pillWarning', danger: 'pillDanger', success: 'pillSuccess' };

export function TypePill({ type, english }) {
  const tone = TONE_CLASSES[managementMovementMeta(type)?.tone];
  return <span className={`${styles.pill} ${styles[tone] || styles.pillNeutral}`}>{treasuryMovementLabel(type, english ? 'en' : 'ar')}</span>;
}

// The store name keeps its own direction; each amount stays one LTR run with its sign.
function storeInsufficientMessage(copy, storeName, balance, amount) {
  const [before, after] = copy.storeInsufficient('\ufffc', balance, amount).split('\ufffc');
  return <>{isolateMoney(before)}<bdi>{storeName}</bdi>{isolateMoney(after)}</>;
}

/** The prototype's cash-count status pill for a store row, from the API's cash_count_status. */
export function CountStatusPill({ site, copy, currency }) {
  const status = site.cash_count_status;
  const adjustment = site.latest_count?.adjustment_reference;
  if (!status || status.state === 'none') return <span className={`${styles.pill} ${styles.pillNeutral}`}>{copy.noCount}</span>;
  const diffCents = cents(status.current_diff);
  if (status.state === 'matched') {
    return <span className={`${styles.pill} ${styles.pillSuccess}`}>{adjustment ? <>{copy.closedLabel} · <bdi>{adjustment}</bdi></> : copy.matched}</span>;
  }
  if (status.state === 'stale') return <span className={`${styles.pill} ${styles.pillWarning}`}><bdi>{isolateMoney(copy.changed(signedMoneyCents(diffCents, currency)))}</bdi></span>;
  return <span className={`${styles.pill} ${styles.pillDanger}`}><bdi>{isolateMoney(copy.diff(signedMoneyCents(diffCents, currency)))}</bdi></span>;
}

/** Withdrawal modal: the prototype's variance notice, close-variance checkbox and required reason. */
export function VarianceClosureFields({ diffCents, calculatedCents, closeVariance, onCloseVarianceChange, reason, onReasonChange, disabled, copy, currency }) {
  if (diffCents === 0) return <p className={`${styles.notice} ${styles.noticeMatch}`} role="status">{copy.countMatches}</p>;
  const amount = money(Math.abs(diffCents) / 100, currency);
  const calculated = money(calculatedCents / 100, currency);
  return (
    <div className={styles.varianceFields}>
      <p className={`${styles.notice} ${styles.noticeDiff}`} role="status">{diffCents < 0 ? copy.shortage(amount, calculated) : copy.surplus(amount, calculated)}</p>
      <label className={styles.checkboxRow}>
        <input type="checkbox" checked={closeVariance} disabled={disabled} onChange={(event) => onCloseVarianceChange(event.target.checked)} />
        <span>
          <strong><bdi>{inlineValue(copy.closeVariance, <bdi dir="ltr">{signedMoneyCents(diffCents, currency)}</bdi>)}</bdi></strong>
          <small>{copy.closeVarianceHint}</small>
        </span>
      </label>
      {closeVariance ? (
        <label className={styles.field}>
          <span>{copy.varianceReason}</span>
          <input dir="auto" aria-label={copy.varianceReason} type="text" maxLength={1000} placeholder={copy.varianceReasonPlaceholder} value={reason} disabled={disabled} onChange={(event) => onReasonChange(event.target.value)} />
        </label>
      ) : null}
    </div>
  );
}

function useModalProps({ english, theme }) {
  return { theme, lang: english ? 'en' : 'ar', dir: english ? 'ltr' : 'rtl', closeLabel: english ? 'Close' : 'إغلاق' };
}

/** Port of the prototype's ReverseMovementForm in the shared centered modal. */
export function ReverseMovementDialog({ target, sites, managementBalance, english, theme, onClose, onPosted, onConflict }) {
  const copy = CORRECTION_COPY[english ? 'en' : 'ar'];
  const currency = '$';
  const modalProps = useModalProps({ english, theme });
  const [reason, setReason] = useState('');
  const [state, setState] = useState({ loading: false, error: '' });
  const key = useRef(newIdempotencyKey());

  const site = target ? sites.find((candidate) => candidate.store.id === target.storeId) : null;
  const storeName = storeDisplayName(site?.store, english) || target?.storeName || '';
  const storeBalanceCents = site ? cents(site.balance) : null;
  const managementCents = cents(managementBalance);
  const storeAfter = target?.storeDelta === null || storeBalanceCents === null ? null : storeBalanceCents + target.storeDelta;
  const managementAfter = target?.managementDelta === null ? null : managementCents + (target?.managementDelta ?? 0);
  const managementInsufficient = managementAfter !== null && managementAfter < 0;
  const storeInsufficient = storeAfter !== null && storeAfter < 0;
  const blocked = managementInsufficient || storeInsufficient;
  const canSubmit = Boolean(target) && !blocked && reason.trim() !== '' && !state.loading;

  const close = () => {
    if (!state.loading) onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    setState({ loading: true, error: '' });
    try {
      await createTreasuryReversal({
        movement_id: target.movementId,
        reason: reason.trim(),
        idempotency_key: key.current,
        ...(target.storeDelta !== null ? { store_expected_balance: site?.balance ?? '0.00' } : {}),
        ...(target.managementDelta !== null ? { management_expected_balance: managementBalance } : {}),
      });
      onPosted(copy.reverseSuccess(target.reference));
    } catch (error) {
      console.error('ReverseMovementDialog.submit: failed to post treasury reversal', { movementId: target.movementId, status: error?.status, message: error?.message });
      const conflict = correctionConflict(error);
      if (conflict) {
        key.current = newIdempotencyKey();
        await onConflict();
      }
      setState({ loading: false, error: conflict ? copy.conflicts[conflict] : describeApiError(error, copy.reverseError) });
    }
  };

  return (
    <Modal
      isOpen={Boolean(target)}
      onClose={close}
      title={target ? copy.reverseTitle(target.reference) : ''}
      size="md"
      closeOnBackdrop={!state.loading}
      {...modalProps}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={state.loading}>{copy.cancel}</Button>
          <Button type="submit" form="treasury-reversal-form" icon={Undo2} loading={state.loading} disabled={!canSubmit}>{target ? copy.confirmReverse(target.reference) : ''}</Button>
        </>
      )}
    >
      {target ? <form id="treasury-reversal-form" className={styles.operationForm} onSubmit={submit}>
        <p className={`${styles.notice} ${styles.noticeWarn}`}>{copy.reverseIntro}</p>
        <dl className={styles.kvList}>
          <div><dt>{copy.originalReference}</dt><dd><bdi dir="ltr">{target.reference}</bdi> · {formatDateTime(target.postedAt, english)}</dd></div>
          <div><dt>{copy.movementType}</dt><dd><TypePill type={target.type} english={english} /></dd></div>
          {storeName ? <div><dt>{copy.affectedStore}</dt><dd><bdi>{storeName}</bdi></dd></div> : null}
          <div><dt>{copy.originalNote}</dt><dd dir="auto">{target.note}</dd></div>
          {managementAfter !== null ? <div><dt>{copy.managementEffect}</dt><dd className={target.managementDelta >= 0 ? styles.amountIn : styles.amountOut} data-testid="reversal-management-effect"><bdi dir="ltr">{signedMoneyCents(target.managementDelta, currency)} ({money(managementCents / 100, currency)} → {money(managementAfter / 100, currency)})</bdi></dd></div> : null}
          {storeAfter !== null ? <div><dt>{inlineValue(copy.storeEffect, <bdi>{storeName}</bdi>)}</dt><dd className={target.storeDelta >= 0 ? styles.amountIn : styles.amountOut} data-testid="reversal-store-effect"><bdi dir="ltr">{signedMoneyCents(target.storeDelta, currency)} ({money(storeBalanceCents / 100, currency)} → {money(storeAfter / 100, currency)})</bdi></dd></div> : null}
        </dl>
        {blocked ? <p className={styles.validation} role="alert">{managementInsufficient
          ? isolateMoney(copy.managementInsufficient(money(managementCents / 100, currency), money(Math.abs(target.managementDelta) / 100, currency)))
          : storeInsufficientMessage(copy, storeName, money(storeBalanceCents / 100, currency), money(Math.abs(target.storeDelta) / 100, currency))}</p> : null}
        <label className={styles.field}>
          <span>{copy.reverseReason}</span>
          <textarea dir="auto" aria-label={copy.reverseReason} rows={3} maxLength={1000} required placeholder={copy.reverseReasonPlaceholder} value={reason} disabled={state.loading} onChange={(event) => { setReason(event.target.value); key.current = newIdempotencyKey(); }} />
        </label>
        {state.error ? <p className={styles.validation} role="alert">{state.error}</p> : null}
      </form> : null}
    </Modal>
  );
}

/** Closes the latest count's open variance outside a withdrawal (#95 §3 deferred review). */
export function VarianceAdjustmentDialog({ site, english, theme, onClose, onPosted, onConflict }) {
  const copy = CORRECTION_COPY[english ? 'en' : 'ar'];
  const currency = '$';
  const modalProps = useModalProps({ english, theme });
  const [reason, setReason] = useState('');
  const [state, setState] = useState({ loading: false, error: '' });
  const key = useRef(newIdempotencyKey());
  const count = site?.latest_count;
  const varianceCents = cents(count?.variance_amount);
  const balanceCents = cents(site?.balance);
  const afterCents = balanceCents + varianceCents;
  const negative = afterCents < 0;
  const canSubmit = Boolean(count) && reason.trim() !== '' && !negative && !state.loading;

  const close = () => {
    if (!state.loading) onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    setState({ loading: true, error: '' });
    try {
      await createTreasuryVarianceAdjustment({ count_id: count.id, expected_balance: site.balance, reason: reason.trim(), idempotency_key: key.current });
      onPosted(copy.adjustmentSuccess);
    } catch (error) {
      console.error('VarianceAdjustmentDialog.submit: failed to post variance adjustment', { countId: count.id, status: error?.status, message: error?.message });
      const conflict = correctionConflict(error);
      if (conflict) {
        key.current = newIdempotencyKey();
        await onConflict();
      }
      setState({ loading: false, error: conflict ? copy.conflicts[conflict] : describeApiError(error, copy.adjustmentError) });
    }
  };

  return (
    <Modal
      isOpen={Boolean(site)}
      onClose={close}
      title={site ? copy.adjustmentTitle(storeDisplayName(site.store, english)) : ''}
      size="md"
      closeOnBackdrop={!state.loading}
      {...modalProps}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={state.loading}>{copy.cancel}</Button>
          <Button type="submit" form="treasury-variance-form" icon={Scale} loading={state.loading} disabled={!canSubmit}>{inlineValue(copy.confirmAdjustment, <bdi dir="ltr">{signedMoneyCents(varianceCents, currency)}</bdi>)}</Button>
        </>
      )}
    >
      {count ? <form id="treasury-variance-form" className={styles.operationForm} onSubmit={submit}>
        <p className={`${styles.notice} ${styles.noticeWarn}`}>{copy.adjustmentIntro}</p>
        <dl className={styles.kvList}>
          <div><dt>{copy.countedAt}</dt><dd>{formatDateTime(count.counted_at, english)} · <bdi>{count.counted_by || '—'}</bdi></dd></div>
          <div><dt>{copy.countedCash}</dt><dd>{money(count.actual_amount, currency)}</dd></div>
          <div><dt>{copy.calculatedAtCount}</dt><dd><bdi dir="ltr">{money(count.calculated_amount, currency)}</bdi></dd></div>
          <div><dt>{copy.currentBalance}</dt><dd><bdi dir="ltr">{money(site.balance, currency)}</bdi></dd></div>
          <div><dt>{copy.adjustmentAmount}</dt><dd className={varianceCents >= 0 ? styles.amountIn : styles.amountOut}><bdi dir="ltr">{signedMoneyCents(varianceCents, currency)}</bdi></dd></div>
          <div><dt>{copy.balanceAfterAdjustment}</dt><dd data-testid="variance-balance-after"><bdi dir="ltr">{money(afterCents / 100, currency)}</bdi></dd></div>
        </dl>
        {negative ? <p className={styles.validation} role="alert">{copy.adjustmentNegative}</p> : null}
        <label className={styles.field}>
          <span>{copy.varianceReason}</span>
          <input dir="auto" aria-label={copy.varianceReason} type="text" maxLength={1000} placeholder={copy.varianceReasonPlaceholder} value={reason} disabled={state.loading} onChange={(event) => { setReason(event.target.value); key.current = newIdempotencyKey(); }} />
        </label>
        {state.error ? <p className={styles.validation} role="alert">{state.error}</p> : null}
      </form> : null}
    </Modal>
  );
}
