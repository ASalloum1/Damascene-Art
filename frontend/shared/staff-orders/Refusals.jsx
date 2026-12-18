import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, Undo2 } from 'lucide-react';
import { useDesk } from './deskContext.js';
import './refusals.css';

// Ported from the approved #272 prototype (d247742b, frontend/shared/staff-orders/Refusals.jsx).
// Only the data layer changed: orders carry their outcome (#297) and actions go through `run`.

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

function destinationName(destination, t) {
  return destination?.kind === 'online' ? t('المتجر الإلكتروني', 'Online store') : destination?.name;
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
  const [reason, setReason] = useState('');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const refused = t('رفض عند الاستلام', 'Refused at delivery');
  const delivered = t('تم التسليم', 'Delivered');
  const result = order.refusal
    ? { status: 'refused', date: order.refusal.refused_at }
    : order.status === 'completed' && order.delivered_at
      ? { status: 'completed', date: order.delivered_at }
      : null;
  if (result)
    return (
      <section className="od-surface" role="status">
        <h3>
          {result.status === 'completed' ? delivered : t('مرفوض عند الاستلام', 'Refused at delivery')} ·{' '}
          {date(result.date)}
        </h3>
        {order.refusal ? <Reason parcel={order.refusal} /> : null}
      </section>
    );

  if (!order.can_deliver && !order.can_refuse) return null;

  async function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (mode === 'refuse' && (!reason || !destination)) {
      event.currentTarget.querySelector(!reason ? 'input[type=radio]' : 'select')?.focus();
      return;
    }
    const done =
      mode === 'deliver'
        ? await run('deliverOrder', order.id)
        : await run('refuseOrder', order.id, {
            reason,
            destination_store_id: Number(destination),
            note: note.trim() || null,
          });
    if (!done) return;
    // The `?open=refuse` link picks the first shipped order; keep this order open once it is not
    // shipped. Clear the saved form first, or the unsaved-changes guard holds the link change.
    if (['refuse', 'delivery'].includes(query.open)) {
      flushSync(() => {
        setReason('');
        setDestination('');
        setNote('');
      });
      change({ open: String(order.id) });
    }
  }

  const form = (
    <form
      className="od-stack refusal-form"
      data-edited={Boolean(reason || destination || note)}
      onSubmit={submit}
      noValidate
    >
      {mode === 'deliver' ? (
        <p>
          {t(
            'تأكيد استلام الزبون كامل الطلب اليوم؟ تبدأ مهلة الإرجاع من تاريخ التسليم.',
            'Confirm delivery of the entire order today? The return window starts on the delivery date.',
          )}
        </p>
      ) : (
        <>
          <fieldset className="od-options">
            <legend>{t('سبب رفض الطرد كاملاً', 'Reason for refusing the entire parcel')}</legend>
            {['defect', 'no_defect'].map((value) => (
              <label key={value}>
                <input type="radio" name="reason" checked={reason === value} onChange={() => setReason(value)} />
                {value === 'defect' ? t('فيه عيب', 'Defective') : t('بلا عيب', 'No defect')}
              </label>
            ))}
            {submitted && !reason && (
              <p className="od-error" role="alert">
                {t('اختر سبب الرفض', 'Choose a reason')}
              </p>
            )}
          </fieldset>
          {reason && (
            <p role="status">
              {reason === 'defect' ? (
                t(
                  'لا يدفع الزبون شيئاً ولا تُحسب عليه هذه المرة.',
                  'No charge to the customer. This refusal does not count against them.',
                )
              ) : (
                <>
                  {t(
                    'يدفع الزبون أجرة الشحن للمندوب ويزيد العدّاد بمقدار 1.',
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
          <label className="od-field">
            {t('مكان استلام الطرد', 'Return destination')}
            <select
              name="destination"
              autoComplete="off"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              aria-invalid={submitted && !destination}
            >
              <option value="">{t('اختر الموقع', 'Select a location')}</option>
              {(order.refusal_destinations ?? []).map((value) => (
                <option key={value.store_id} value={value.store_id}>
                  {destinationName(value, t)}
                </option>
              ))}
            </select>
            {submitted && !destination && (
              <small className="od-error" role="alert">
                {t('حدّد مكان الاستلام', 'Choose a return destination')}
              </small>
            )}
          </label>
          <label className="od-field">
            {t('ملاحظة اختيارية', 'Optional note')}
            <textarea
              autoComplete="off"
              name="note"
              dir="auto"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
        </>
      )}
      <div className="od-actions">
        <Button type="submit" disabled={pending}>
          {mode === 'deliver' ? t('تأكيد التسليم', 'Confirm delivery') : t('تسجيل الرفض', 'Record refusal')}
        </Button>
        <Button variant="outline" onClick={() => setMode('')}>
          {t('تراجع', 'Back')}
        </Button>
      </div>
    </form>
  );
  return (
    <section className="od-stack">
      <div className="od-line delivery-actions">
        <h3>{t('نتيجة التوصيل', 'Delivery outcome')}</h3>
        <div className="od-actions">
          {order.can_deliver ? (
            <Button icon={Check} onClick={() => setMode('deliver')}>
              {delivered}
            </Button>
          ) : null}
          {order.can_refuse ? (
            <Button icon={Undo2} variant="outline" onClick={() => setMode('refuse')}>
              {refused}
            </Button>
          ) : null}
        </div>
      </div>
      {mode && form}
    </section>
  );
}
