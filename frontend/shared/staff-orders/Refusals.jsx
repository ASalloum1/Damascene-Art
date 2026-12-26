import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, Undo2 } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog, State } from './Desk.jsx';
import { destinationName } from './labels.js';
import { useUnsavedChanges } from '../unsavedChanges.js';
import './refusals.css';

// Ported from the approved #272 prototype (d247742b, frontend/shared/staff-orders/Refusals.jsx).
// Orders carry their outcome (#297). The receipt also records the courier payment (#351).

export function RefusalCount({ count }) {
  const { t } = useDesk();
  // Only the admin and the online manager get the count (#194); other payloads omit it.
  if (count == null) return null;
  return (
    <span className="refusal-count" data-flagged={count > 0}>
      <span>{t('مرات الرفض بلا عيب', 'Refusals without defect')}</span>
      <strong>{count}</strong>
    </span>
  );
}

export function Reason({ parcel }) {
  const { t } = useDesk();
  return (
    <div className="parcel-reason">
      <strong>{parcel.reason === 'defect' ? t('فيه عيب', 'Defective') : t('بلا عيب', 'No defect')}</strong>
      <span>
        {' · '}
        <bdi>{destinationName(parcel.destination, t)}</bdi>
      </span>
      {parcel.note && <p dir="auto">{parcel.note}</p>}
    </div>
  );
}

export function Delivery({ order, run, pending }) {
  const { t, query, change, Button, date } = useDesk();
  const [mode, setMode] = useState(query.open === 'refuse' && order.can_refuse ? 'refuse' : '');
  const deliverButton = useRef(null);
  const refuseButton = useRef(null);
  const [reason, setReason] = useState('');
  const [destination, setDestination] = useState('');
  const [destinationError, setDestinationError] = useState('');
  const destinationField = useRef(null);
  const destinationId = useId();
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const reasonErrorId = useId();
  const edited = Boolean(reason || destination || note);
  function clear() {
    setReason('');
    setDestination('');
    setDestinationError('');
    setNote('');
    setSubmitted(false);
  }
  const { requestClose } = useUnsavedChanges(edited, () => {
    setMode('');
    clear();
  });
  const refused = t('رفض عند الاستلام', 'Refused at delivery');
  const delivered = t('تم التسليم', 'Delivered');
  const result = order.refusal
    ? { status: 'refused', date: order.refusal.refused_at }
    : order.status === 'completed' && order.delivered_at
      ? { status: 'completed', date: order.delivered_at }
      : null;
  // A save closes the popup and the result replaces its opener, so focus would fall to <body>; move
  // it to the result once it shows. Only after a save here, never on opening a finished order.
  const saved = useRef(false);
  const resultBlock = useRef(null);
  const resultStatus = result?.status;
  useEffect(() => {
    if (!resultStatus || !saved.current) return;
    saved.current = false;
    resultBlock.current?.focus();
  }, [resultStatus]);
  if (result)
    return (
      <section ref={resultBlock} tabIndex={-1} className="od-surface" role="status">
        <h3>
          {result.status === 'completed' ? delivered : t('مرفوض عند الاستلام', 'Refused at delivery')} ·{' '}
          {date(result.date)}
        </h3>
        {order.refusal ? <Reason parcel={order.refusal} /> : null}
      </section>
    );

  // The write has committed. Do not offer the old actions while the list and details reload.
  if (mode === 'saved') return <State loading />;
  if (!order.can_deliver && !order.can_refuse) return null;

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (mode === 'refuse' && (!reason || !destination)) {
      event.currentTarget.querySelector(!reason ? 'input[type=radio]' : 'select')?.focus();
      return;
    }
    saved.current = true;
    const done =
      mode === 'deliver'
        ? await run('deliverOrder', order.id)
        : await run('refuseOrder', order.id, {
            reason,
            destination_store_id: Number(destination),
            note: note.trim() || null,
          });
    if (done !== true) {
      saved.current = false;
      if (done?.destinationError) {
        setDestination('');
        setDestinationError(done.destinationError);
        destinationField.current?.focus();
      }
      return;
    }
    setMode('saved');
    // The `?open=refuse` link picks the first shipped order; keep this order open once it is not
    // shipped. Clear the saved form first, or the unsaved-changes guard holds the link change.
    if (['refuse', 'delivery'].includes(query.open)) {
      flushSync(clear);
      change({ open: String(order.id) });
    }
  }

  const form = (
    <form
      className="od-stack refusal-form"
      data-edited={edited}
      onSubmit={submit}
      noValidate
    >
      {mode === 'deliver' ? (
        <p>
          {order.is_domestic === false
            ? t('تأكيد استلام العميل كامل الطلب اليوم؟', 'Confirm delivery of the entire order today?')
            : t(
                'تأكيد استلام العميل كامل الطلب اليوم؟ تبدأ مهلة الإرجاع من تاريخ التسليم.',
                'Confirm delivery of the entire order today? The return window starts on the delivery date.',
              )}
        </p>
      ) : (
        <>
          <fieldset className="od-options" aria-describedby={submitted && !reason ? reasonErrorId : undefined}>
            <legend>{t('سبب رفض الطرد كاملاً', 'Reason for refusing the entire parcel')}</legend>
            {['defect', 'no_defect'].map((value) => (
              <label key={value}>
                <input type="radio" name="reason" checked={reason === value} onChange={() => setReason(value)} />
                {value === 'defect' ? t('فيه عيب', 'Defective') : t('بلا عيب', 'No defect')}
              </label>
            ))}
            {submitted && !reason && (
              <p id={reasonErrorId} className="od-error" role="alert">
                {t('اختر سبب الرفض', 'Choose a reason')}
              </p>
            )}
          </fieldset>
          {reason && (
            <p role="status">
              {reason === 'defect' ? (
                t(
                  'لا يدفع العميل شيئاً ولا تُحسب عليه هذه المرة.',
                  'No charge to the customer. This refusal does not count against them.',
                )
              ) : (
                <>
                  {t(
                    'يدفع العميل أجرة الشحن للمندوب ويزيد العدّاد بمقدار 1.',
                    'The customer pays the courier. The count increases by 1.',
                  )}{' '}
                  <br />
                  {t(
                    'إذا دفعتها بدلاً منه، سجّلها في المصاريف مع السبب.',
                    'If you cover the fee, record it under Expenses with the reason.',
                  )}
                </>
              )}
            </p>
          )}
          <div className="od-field">
            <label htmlFor={destinationId}>{t('مكان استلام الطرد', 'Return destination')}</label>
            <select
              id={destinationId}
              ref={destinationField}
              name="destination"
              autoComplete="off"
              value={destination}
              onChange={(event) => {
                setDestinationError('');
                setDestination(event.target.value);
              }}
              aria-invalid={submitted && !destination}
              aria-describedby={submitted && !destination ? `${destinationId}-error` : undefined}
            >
              <option value="">{t('اختر الموقع', 'Select a location')}</option>
              {(order.refusal_destinations ?? []).map((value) => (
                <option key={value.store_id} value={value.store_id}>
                  {destinationName(value, t)}
                </option>
              ))}
            </select>
            {submitted && !destination && (
              <small id={`${destinationId}-error`} className="od-error" role="alert">
                {destinationError || t('حدّد مكان الاستلام', 'Choose a return destination')}
              </small>
            )}
          </div>
          <label className="od-field">
            {t('ملاحظة اختيارية', 'Optional note')}
            <textarea
              autoComplete="off"
              name="note"
              dir="auto"
              placeholder=" "
              rows={1}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
        </>
      )}
      <div className="od-actions">
        <Button variant="outline" onClick={requestClose}>
          {t('تراجع', 'Back')}
        </Button>
        <Button type="submit" disabled={pending}>
          {mode === 'deliver' ? t('تأكيد التسليم', 'Confirm delivery') : t('تسجيل الرفض', 'Record refusal')}
        </Button>
      </div>
    </form>
  );
  const title = mode === 'deliver' ? delivered : refused;
  return (
    <section className="od-stack">
      <div className="od-line delivery-actions">
        <h3>{t('نتيجة التوصيل', 'Delivery outcome')}</h3>
        {/* Refuse sits before deliver (owner review, 2026-12-19). */}
        <div className="od-actions">
          {order.can_refuse ? (
            <Button ref={refuseButton} icon={Undo2} variant="outline" onClick={() => setMode('refuse')}>
              {refused}
            </Button>
          ) : null}
          {order.can_deliver ? (
            <Button ref={deliverButton} icon={Check} onClick={() => setMode('deliver')}>
              {delivered}
            </Button>
          ) : null}
        </div>
      </div>
      {/* Both forms open in a popup (owner review, 2026-12-19). The desk's native dialog stacks over
          the Admin order window, which is itself a modal <dialog>. */}
      {mode ? (
        <Dialog
          title={
            <>
              {title} <bdi dir="ltr">{order.order_number}</bdi>
            </>
          }
          label={`${title} ${order.order_number}`}
          className="od-dialog-form"
          returnFocus={mode === 'deliver' ? deliverButton : refuseButton}
          close={requestClose}
        >
          {form}
        </Dialog>
      ) : null}
    </section>
  );
}
