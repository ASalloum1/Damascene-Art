// Ticket #116: variance adjustment and movement reversal on the Treasury Management page.
// Ported from the approved prototype (prototype/treasury-withdrawal @ a4e996fd): the withdrawal
// modal's count/variance section, ReverseMovementForm, the ledger's reverse action, and the
// store statement's management movement rows.
import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Scale, Undo2 } from 'lucide-react';
import { createTreasuryReversal, createTreasuryVarianceAdjustment, describeApiError, fetchTreasury } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { cents, formatDateTime, localDay, money, newIdempotencyKey, signedMoneyCents } from './treasuryMoney.js';
import { CORRECTION_COPY, correctionConflict, movementNote, reversalTarget } from './treasuryCorrectionsModel.js';
import styles from './TreasuryManagement.module.css';

const TYPE_TONES = {
  treasury_withdrawal: 'pillGold',
  site_cash_funding: 'pillInfo',
  treasury_variance_adjustment: 'pillWarning',
  movement_reversal: 'pillDanger',
  management_treasury_spending: 'pillWarning',
  management_treasury_deposit: 'pillSuccess',
};

export function TypePill({ type, copy }) {
  return <span className={`${styles.pill} ${styles[TYPE_TONES[type]] || styles.pillNeutral}`}>{copy.types[type] || type}</span>;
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
  if (status.state === 'stale') return <span className={`${styles.pill} ${styles.pillWarning}`}><bdi>{copy.changed(signedMoneyCents(diffCents, currency))}</bdi></span>;
  return <span className={`${styles.pill} ${styles.pillDanger}`}><bdi>{copy.diff(signedMoneyCents(diffCents, currency))}</bdi></span>;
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
          <strong><bdi>{copy.closeVariance(signedMoneyCents(diffCents, currency))}</bdi></strong>
          <small>{copy.closeVarianceHint}</small>
        </span>
      </label>
      {closeVariance ? (
        <label className={styles.field}>
          <span>{copy.varianceReason}</span>
          <input aria-label={copy.varianceReason} type="text" maxLength={1000} placeholder={copy.varianceReasonPlaceholder} value={reason} disabled={disabled} onChange={(event) => onReasonChange(event.target.value)} />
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
  const storeName = site?.store.name || target?.storeName || '';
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
          <Button type="submit" form="treasury-reversal-form" variant="danger" icon={Undo2} loading={state.loading} disabled={!canSubmit}>{target ? copy.confirmReverse(target.reference) : ''}</Button>
        </>
      )}
    >
      {target ? <form id="treasury-reversal-form" className={styles.operationForm} onSubmit={submit}>
        <p className={`${styles.notice} ${styles.noticeWarn}`}>{copy.reverseIntro}</p>
        <dl className={styles.kvList}>
          <div><dt>{copy.originalReference}</dt><dd><bdi>{target.reference}</bdi> · {formatDateTime(target.postedAt, english)}</dd></div>
          <div><dt>{copy.movementType}</dt><dd><TypePill type={target.type} copy={copy} /></dd></div>
          {storeName ? <div><dt>{copy.affectedStore}</dt><dd>{storeName}</dd></div> : null}
          <div><dt>{copy.originalNote}</dt><dd>{target.note}</dd></div>
          {managementAfter !== null ? <div><dt>{copy.managementEffect}</dt><dd className={target.managementDelta >= 0 ? styles.amountIn : styles.amountOut} data-testid="reversal-management-effect"><bdi dir="ltr">{signedMoneyCents(target.managementDelta, currency)} ({money(managementCents / 100, currency)} → {money(managementAfter / 100, currency)})</bdi></dd></div> : null}
          {storeAfter !== null ? <div><dt>{copy.storeEffect(storeName)}</dt><dd className={target.storeDelta >= 0 ? styles.amountIn : styles.amountOut} data-testid="reversal-store-effect"><bdi dir="ltr">{signedMoneyCents(target.storeDelta, currency)} ({money(storeBalanceCents / 100, currency)} → {money(storeAfter / 100, currency)})</bdi></dd></div> : null}
        </dl>
        {blocked ? <p className={styles.validation} role="alert">{managementInsufficient
          ? copy.managementInsufficient(money(managementCents / 100, currency), money(Math.abs(target.managementDelta) / 100, currency))
          : copy.storeInsufficient(storeName, money(storeBalanceCents / 100, currency), money(Math.abs(target.storeDelta) / 100, currency))}</p> : null}
        <label className={styles.field}>
          <span>{copy.reverseReason}</span>
          <textarea aria-label={copy.reverseReason} rows={3} maxLength={1000} required placeholder={copy.reverseReasonPlaceholder} value={reason} disabled={state.loading} onChange={(event) => { setReason(event.target.value); key.current = newIdempotencyKey(); }} />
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
      title={site ? copy.adjustmentTitle(site.store.name) : ''}
      size="md"
      closeOnBackdrop={!state.loading}
      {...modalProps}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={state.loading}>{copy.cancel}</Button>
          <Button type="submit" form="treasury-variance-form" icon={Scale} loading={state.loading} disabled={!canSubmit}>{copy.confirmAdjustment(signedMoneyCents(varianceCents, currency))}</Button>
        </>
      )}
    >
      {count ? <form id="treasury-variance-form" className={styles.operationForm} onSubmit={submit}>
        <p className={`${styles.notice} ${styles.noticeWarn}`}>{copy.adjustmentIntro}</p>
        <dl className={styles.kvList}>
          <div><dt>{copy.countedAt}</dt><dd>{formatDateTime(count.counted_at, english)} · {count.counted_by || '—'}</dd></div>
          <div><dt>{copy.countedCash}</dt><dd>{money(count.actual_amount, currency)}</dd></div>
          <div><dt>{copy.calculatedAtCount}</dt><dd>{money(count.calculated_amount, currency)}</dd></div>
          <div><dt>{copy.currentBalance}</dt><dd>{money(site.balance, currency)}</dd></div>
          <div><dt>{copy.adjustmentAmount}</dt><dd className={varianceCents >= 0 ? styles.amountIn : styles.amountOut}><bdi dir="ltr">{signedMoneyCents(varianceCents, currency)}</bdi></dd></div>
          <div><dt>{copy.balanceAfterAdjustment}</dt><dd data-testid="variance-balance-after">{money(afterCents / 100, currency)}</dd></div>
        </dl>
        {negative ? <p className={styles.validation} role="alert">{copy.adjustmentNegative}</p> : null}
        <label className={styles.field}>
          <span>{copy.varianceReason}</span>
          <input aria-label={copy.varianceReason} type="text" maxLength={1000} placeholder={copy.varianceReasonPlaceholder} value={reason} disabled={state.loading} onChange={(event) => { setReason(event.target.value); key.current = newIdempotencyKey(); }} />
        </label>
        {state.error ? <p className={styles.validation} role="alert">{state.error}</p> : null}
      </form> : null}
    </Modal>
  );
}

/**
 * The store's daily statement for Admin: balance line plus the conditional management movements
 * section, where withdrawals, funding, variance adjustments and reversals can be reversed.
 */
export function StoreStatementDialog({ site, english, theme, revision, onClose, onReverse, onWithdraw }) {
  const copy = CORRECTION_COPY[english ? 'en' : 'ar'];
  const currency = '$';
  const modalProps = useModalProps({ english, theme });
  const [date, setDate] = useState(localDay);
  const [result, setResult] = useState({ key: '', statement: null, error: false });
  const storeId = site?.store.id;
  const requestKey = storeId ? `${storeId}|${date}|${revision}` : '';

  useEffect(() => {
    if (!storeId) return undefined;
    const controller = new AbortController();
    fetchTreasury({ date, store_id: storeId, signal: controller.signal }).then((statement) => {
      if (!controller.signal.aborted) setResult({ key: `${storeId}|${date}|${revision}`, statement, error: false });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      console.error('StoreStatementDialog: failed to load store treasury statement', { storeId, date, status: error?.status, message: error?.message });
      setResult({ key: `${storeId}|${date}|${revision}`, statement: null, error: true });
    });
    return () => controller.abort();
  }, [storeId, date, revision]);

  const loading = Boolean(requestKey) && result.key !== requestKey;
  const statement = result.key === requestKey ? result.statement : null;
  const movements = statement?.management_movements || [];

  return (
    <Modal isOpen={Boolean(site)} onClose={onClose} title={site ? copy.statementTitle(site.store.name) : ''} size="lg" {...modalProps}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{copy.close}</Button>
          {site ? <Button icon={ArrowDownToLine} onClick={() => onWithdraw(site)} disabled={cents(site.balance) <= 0}>{english ? 'Withdraw' : 'سحب نقد'}</Button> : null}
        </>
      )}
    >
      {site ? <div className={styles.operationForm}>
        <label className={styles.field}>
          <span>{copy.statementDate}</span>
          <input aria-label={copy.statementDate} lang="en" dir="ltr" type="date" value={date} max={localDay()} onChange={(event) => setDate(event.target.value || localDay())} />
        </label>
        {loading ? <p className={styles.loading} role="status">{copy.loadingStatement}</p> : null}
        {!loading && result.error ? <p className={styles.validation} role="alert">{copy.statementError}</p> : null}
        {statement ? <>
          <dl className={styles.preview}>
            <div><dt>{copy.opening}</dt><dd>{money(statement.opening_balance, currency)}</dd></div>
            <div><dt>{copy.incoming}</dt><dd>{money(statement.incoming_amount, currency)}</dd></div>
            <div><dt>{copy.outgoing}</dt><dd>{money(statement.outgoing_amount, currency)}</dd></div>
            <div><dt>{copy.calculatedBalance}</dt><dd data-testid="statement-calculated-balance">{money(statement.calculated_balance, currency)}</dd></div>
          </dl>
          <section className={styles.statementSection} aria-labelledby="statement-management-movements">
            <header>
              <h3 id="statement-management-movements">{copy.managementMovementsTitle}</h3>
              <p>{copy.managementMovementsHint}</p>
            </header>
            {movements.length ? <ul className={styles.movementList}>
              {movements.map((movement) => {
                const signedCents = cents(movement.signed_amount);
                const canReverse = movement.type !== 'movement_reversal' && !movement.reversed_by && movement.movement_id;
                return (
                  <li key={movement.id} className={styles.movementItem} data-testid={`statement-movement-${movement.reference}`}>
                    <div>
                      <div className={styles.movementTitleRow}>
                        <TypePill type={movement.type} copy={copy} />
                        {movement.reversed_by ? <span className={`${styles.pill} ${styles.pillNeutral}`}>{copy.reversedLabel} (<bdi>{movement.reversed_by}</bdi>)</span> : null}
                      </div>
                      <p className={styles.movementNote}>{movementNote(movement, english)}</p>
                      <p className={styles.movementMeta}><bdi>{movement.reference}</bdi> · {formatDateTime(movement.posted_at, english)} · {movement.recorded_by || '—'}</p>
                    </div>
                    <div className={styles.movementSide}>
                      <strong className={signedCents >= 0 ? styles.amountIn : styles.amountOut}><bdi dir="ltr">{signedMoneyCents(signedCents, currency)}</bdi></strong>
                      {canReverse ? <button type="button" className={styles.reverseButton} onClick={() => onReverse(reversalTarget({ ...movement, store: site.store }, 'store'))}>
                        <Undo2 size={12} aria-hidden="true" /><span>{copy.reverse}</span>
                      </button> : null}
                    </div>
                  </li>
                );
              })}
            </ul> : <p className={styles.empty}>{copy.noManagementMovements}</p>}
          </section>
        </> : null}
      </div> : null}
    </Modal>
  );
}
