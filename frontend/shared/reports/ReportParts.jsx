import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertTriangle, ArrowDownLeft, Check, CircleSlash, RefreshCw, Send } from 'lucide-react';
import { STATUS } from './receivablesModel.js';
import { tr, formatDateTime, formatMoney, makeIdempotencyKey, PERIOD_PRESETS, presetOf, presetRange } from './reportFormat.js';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { isMoneyAmount, moneyAmountMessage } from '../moneyAmount.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import styles from './parts.module.css';

export function StatusBadge({ status, english }) {
  return <span className={styles.badge} data-status={status}>{STATUS[status]?.[english ? 'en' : 'ar'] ?? status}</span>;
}

export function PeriodControl({ from, to, today, onChange, english, idPrefix }) {
  const t = tr(english);
  const preset = presetOf(from, to, today);
  const [showCustom, setShowCustom] = useState(false);
  const custom = showCustom || preset === 'custom';
  return (
    <div className={styles.period}>
      <div className={styles.segmented} role="group" aria-label={t('الفترة', 'Period')}>
        {PERIOD_PRESETS.map((item) => {
          const selected = item.id === 'custom' ? custom : (!custom && preset === item.id);
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              disabled={!today && item.id !== 'custom' && item.id !== 'today'}
              className={styles.segment}
              onClick={() => {
                if (item.id === 'custom') { setShowCustom(true); return; }
                setShowCustom(false);
                onChange(item.id === 'today' ? {} : presetRange(item.id, today));
              }}
            >
              {english ? item.en : item.ar}
            </button>
          );
        })}
      </div>
      {custom ? (
        <div className={styles.dates}>
          <label htmlFor={`${idPrefix}-from`}>{t('من', 'From')}</label>
          <input id={`${idPrefix}-from`} type="date" lang="en" dir="ltr" value={from} max={to} onChange={(event) => event.target.value && onChange({ from: event.target.value, to })} />
          <label htmlFor={`${idPrefix}-to`}>{t('إلى', 'To')}</label>
          <input id={`${idPrefix}-to`} type="date" lang="en" dir="ltr" value={to} min={from} onChange={(event) => event.target.value && onChange({ from, to: event.target.value })} />
        </div>
      ) : null}
    </div>
  );
}

export function SiteFilter({ stores, storeId, onChange, english }) {
  const t = tr(english);
  return (
    <div className={styles.siteFilter}>
      <label htmlFor="report-site">{t('المتجر', 'Store')}</label>
      <select id="report-site" value={storeId} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('كل المتاجر', 'All stores')}</option>
        {stores.map((store) => <option key={store.id} value={store.id}>{`\u2068${storeDisplayName(store, english)}\u2069`}</option>)}
      </select>
    </div>
  );
}

export function LoadingBlock({ english, rows = 4 }) {
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <span className={styles.srOnly}>{english ? 'Loading the report…' : 'جارٍ تحميل التقرير…'}</span>
      {Array.from({ length: rows }, (_, index) => <span key={index} className={styles.skeleton} aria-hidden="true" />)}
    </div>
  );
}

export function ErrorBlock({ error, english, onRetry }) {
  const t = tr(english);
  const forbidden = error?.status === 403;
  return (
    <div className={styles.errorBlock} role="alert">
      <AlertTriangle size={20} aria-hidden="true" />
      <div>
        <strong>{forbidden ? t('ليس لديك صلاحية لعرض هذا القسم.', 'You do not have access to this section.') : t('تعذّر تحميل البيانات.', 'The data could not be loaded.')}</strong>
        <p>{forbidden ? t('سجّل الدخول بالحساب المسؤول عن هذا المتجر.', 'Sign in with the account responsible for this store.') : apiErrorMessage(error, { lang: english ? 'en' : 'ar' })}</p>
      </div>
      {forbidden ? null : <button type="button" className={styles.textButton} onClick={onRetry}><RefreshCw size={16} aria-hidden="true" />{t('إعادة المحاولة', 'Try again')}</button>}
    </div>
  );
}

export function EmptyBlock({ icon: Icon, title, children }) {
  return (
    <div className={styles.empty}>
      {Icon ? <Icon size={28} aria-hidden="true" /> : null}
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

/** The whole life of one settlement payment, oldest first. */
export function SettlementTimeline({ settlement, english }) {
  const t = tr(english);
  const events = [
    { id: 'sent', type: 'sent', amount: settlement.sent_amount, at: settlement.sent_at, who: settlement.sent_by },
    ...(settlement.events ?? []).map((event) => ({ ...event, who: event.type === 'receipt' ? event.actual_recipient || event.recorded_by : event.recorded_by })),
  ];
  return (
    <ol className={styles.timeline} aria-label={t(`حركة الدفعة ${settlement.reference}`, `Movement of ${settlement.reference}`)}>
      {events.map((event) => (
        <li key={event.id} data-type={event.type}>
          <span className={styles.timelineIcon} aria-hidden="true">
            {event.type === 'sent' ? <Send size={14} /> : event.type === 'receipt' ? <ArrowDownLeft size={14} /> : <CircleSlash size={14} />}
          </span>
          <div>
            <strong>
              {event.type === 'sent'
                ? t(`أُرسلت ${formatMoney(event.amount, english)}`, `Sent ${formatMoney(event.amount, english)}`)
                : event.type === 'receipt'
                  ? t(`استُلم ${formatMoney(event.amount, english)} بعد العدّ`, `Counted and received ${formatMoney(event.amount, english)}`)
                  : t(`حُرّر ${formatMoney(event.amount, english)} لن يصل`, `Released ${formatMoney(event.amount, english)} that will not arrive`)}
            </strong>
            <span>
              {formatDateTime(event.at, english)}
              {event.who ? <> · <bdi>{event.who}</bdi></> : null}
              {event.type === 'receipt' && event.received_at_store?.name ? <> · <bdi>{storeDisplayName(event.received_at_store, english)}</bdi></> : null}
            </span>
            {event.reason ? <q dir="auto">{event.reason}</q> : null}
          </div>
        </li>
      ))}
      {['in_transit', 'shortage'].includes(settlement.status) ? (
        <li data-type="pending">
          <span className={styles.timelineIcon} aria-hidden="true" />
          <div>
            <strong>{settlement.status === 'in_transit'
              ? t(`بانتظار عدّ ${formatMoney(settlement.outstanding_amount, english)} واستلامه`, `Waiting for ${formatMoney(settlement.outstanding_amount, english)} to be counted`)
              : t(`نقص ${formatMoney(settlement.outstanding_amount, english)} محجوز حتى يصل أو يُحرَّر`, `${formatMoney(settlement.outstanding_amount, english)} short, held until it arrives or is released`)}</strong>
          </div>
        </li>
      ) : null}
    </ol>
  );
}

const isRefused = (error) => error?.status === 422 || error?.status === 409;

function errorText(error, english, kind) {
  const t = tr(english);
  if (isRefused(error)) {
    return kind === 'send'
      ? t('المبلغ أكبر من المتاح الآن. حدّث القائمة وراجع الرصيد.', 'The amount is more than is available now. Refresh and check the balance.')
      : t('المبلغ أكبر من المتبقي على الدفعة. حدّث القائمة وراجعه.', 'The amount is more than what remains on this payment. Refresh and check it.');
  }
  return t('تعذّر الحفظ. أعد المحاولة، وسيبقى رقم العملية نفسه فلا تُسجل مرتين.', 'Saving failed. Try again: the same operation key is kept, so nothing is recorded twice.');
}

/**
 * One amount form (send / receive / release) with a stable idempotency key per attempt.
 * `submit(amount, key, reason)` returns a promise; `onDone()` reloads the data.
 */
function AmountForm({ kind, id, label, hint, max, submitLabel, english, submit, onDone, notify, withReason = false, successText }) {
  const t = tr(english);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [invalid, setInvalid] = useState(false);
  const keyRef = useRef(null);
  const formRef = useRef(null);
  const limits = { zero: kind === 'receive', max };
  const message = invalid ? isolateMoney(moneyAmountMessage(english, limits)) : error && errorText(error, english, kind);
  const Icon = kind === 'send' ? Send : kind === 'release' ? CircleSlash : Check;
  const disabled = max !== undefined && Number(max) <= 0;

  async function onSubmit(event) {
    event.preventDefault();
    if (busy) return;
    if (!isMoneyAmount(amount, limits)) {
      setInvalid(true);
      focusFirstInvalid(formRef);
      return;
    }
    if (!keyRef.current) keyRef.current = makeIdempotencyKey();
    setBusy(true);
    setError(null);
    try {
      await submit(amount, keyRef.current, reason.trim());
      keyRef.current = null;
      setAmount('');
      setReason('');
      notify?.({ message: successText, type: 'success' });
      onDone?.();
    } catch (failure) {
      console.error(`AmountForm.${kind}: request failed`, { id, status: failure?.status });
      // The field is marked and enabled on screen before the focus moves to it.
      flushSync(() => {
        setError(failure);
        setBusy(false);
      });
      focusFirstInvalid(formRef);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} className={styles.amountForm} onSubmit={onSubmit} data-kind={kind} data-edited={amount !== '' || reason !== ''} noValidate>
      <label htmlFor={`report-${kind}-${id}`}>{label}</label>
      <div className={styles.amountRow}>
        <span className={styles.amountInput}>
          <input
            id={`report-${kind}-${id}`}
            type="number"
            inputMode="decimal"
            lang="en"
            dir="ltr"
            min={kind === 'receive' ? '0' : '0.01'}
            max={max}
            step="0.01"
            required
            value={amount}
            disabled={busy || disabled}
            aria-invalid={invalid || isRefused(error)}
            aria-describedby={message ? `report-${kind}-${id}-error` : (hint ? `report-${kind}-${id}-hint` : undefined)}
            onChange={(event) => { keyRef.current = null; setAmount(event.target.value); setError(null); setInvalid(false); }}
          />
          <span aria-hidden="true">$</span>
        </span>
        <button type="submit" className={kind === 'release' ? styles.secondaryAction : styles.primaryAction} disabled={busy || disabled || (withReason && !reason.trim())}>
          <Icon size={16} aria-hidden="true" />{busy ? t('جارٍ الحفظ…', 'Saving…') : submitLabel}
        </button>
      </div>
      {withReason ? (
        <>
          <label htmlFor={`report-${kind}-${id}-reason`}>{t('سبب الحسم الموثّق', 'Documented reason')}</label>
          <textarea dir="auto" maxLength={1000} id={`report-${kind}-${id}-reason`} rows={2} required value={reason} disabled={busy} onChange={(event) => { keyRef.current = null; setReason(event.target.value); setError(null); }} />
        </>
      ) : null}
      {hint && !message ? <small id={`report-${kind}-${id}-hint`}>{hint}</small> : null}
      {message ? <p id={`report-${kind}-${id}-error`} className={styles.formError} role="alert"><AlertTriangle size={16} aria-hidden="true" /><span>{message}</span></p> : null}
    </form>
  );
}

/** The actions the signed-in role may take on one settlement payment. */
export function SettlementActions({ settlement, role, english, api, onDone, notify, userName }) {
  const t = tr(english);
  const open = ['in_transit', 'shortage'].includes(settlement.status);
  if (!open || role === 'online') return null;
  return (
    <div className={styles.actions}>
      <AmountForm
        kind="receive"
        id={settlement.id}
        english={english}
        max={settlement.outstanding_amount}
        label={role === 'admin' ? t('استلمتُ بنفسي نقداً', 'I received cash myself') : t('المبلغ الذي عددته واستلمته الآن', 'Amount you counted and received now')}
        hint={role === 'admin'
          ? <>{t('يُسجل باسمك وفي', 'Recorded under your name at')} <bdi>{settlement.branch?.name}</bdi>.</>
          : <>{t('يُسجل باسم', 'Recorded under')} <bdi>{userName || t('المستخدم الحالي', 'the current user')}</bdi> {t('ويُضاف إلى خزينة الفرع.', 'and added to the branch treasury.')}</>}
        submitLabel={t('تأكيد الاستلام', 'Confirm receipt')}
        successText={t(`سُجل استلام ${settlement.reference}`, `Receipt recorded for ${settlement.reference}`)}
        submit={(amount, key) => api.receive(settlement.id, { amount, idempotency_key: key })}
        onDone={onDone}
        notify={notify}
      />
      {role === 'admin' && settlement.status === 'shortage' ? (
        <AmountForm
          kind="release"
          id={settlement.id}
          english={english}
          max={settlement.outstanding_amount}
          withReason
          label={t('نقص لن يصل', 'Shortfall that will not arrive')}
          hint={t('يعود المبلغ المحرَّر إلى رصيد الفرع المتاح لدفعة جديدة.', 'The released amount goes back to the branch balance available for a new payment.')}
          submitLabel={t('تحرير النقص', 'Release shortfall')}
          successText={t(`حُسم نقص ${settlement.reference}`, `Shortfall released on ${settlement.reference}`)}
          submit={(amount, key, reason) => api.release(settlement.id, { amount, reason, idempotency_key: key })}
          onDone={onDone}
          notify={notify}
        />
      ) : null}
    </div>
  );
}

/** Online manager: send a payment from what a branch may receive now. */
export function SendForm({ branch, english, api, onDone, notify }) {
  const t = tr(english);
  return (
    <AmountForm
      kind="send"
      id={branch.id}
      english={english}
      max={branch.available_amount}
      label={<>{t('مبلغ الدفعة إلى', 'Payment to')} <bdi>{branch.name}</bdi></>}
      hint={Number(branch.available_amount) > 0
        ? t(`المتاح للإرسال ${formatMoney(branch.available_amount, english)}. يُحجز ما بالطريق حتى يُعدّ.`, `${formatMoney(branch.available_amount, english)} available. What is in transit stays held until counted.`)
        : t('لا مبلغ متاحاً للإرسال الآن.', 'Nothing is available to send now.')}
      submitLabel={t('إرسال الدفعة', 'Send payment')}
      successText={t(`أُرسلت دفعة إلى ${branch.name}`, `Payment sent to ${branch.name}`)}
      submit={(amount, key) => api.send({ branch_store_id: branch.id, amount, idempotency_key: key })}
      onDone={onDone}
      notify={notify}
    />
  );
}
