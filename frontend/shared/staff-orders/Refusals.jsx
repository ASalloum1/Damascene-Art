import { useState } from 'react';
import { Bell, Check, PackageOpen, Undo2 } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog, State } from './Desk.jsx';
import { destinations, recordInspection, recordOutcome, useRefusals } from './prototypeOnlyRefusals.js';
import './refusals.css';

export function RefusalCount({ email }) {
  const { counts } = useRefusals();
  const { t, variant } = useDesk();
  return (
    <span className={variant === 'C' ? 'od-tally' : 'od-actions'}>
      <span>{t('مرات الرفض بلا عيب', 'Refusals without defect')}</span>
      <strong>{counts[email] ?? 0}</strong>
    </span>
  );
}

function destinationName(value, t) {
  return value === 'online' ? t('المتجر الإلكتروني', 'Online store') : value;
}

function Reason({ parcel }) {
  const { t } = useDesk();
  return (
    <div>
      <strong>{parcel.reason === 'defect' ? t('فيه عيب', 'Defective') : t('بلا عيب', 'No defect')}</strong>
      <span>
        {' '}
        · <bdi>{destinationName(parcel.destination, t)}</bdi>
      </span>
      {parcel.note && <p dir="auto">{parcel.note}</p>}
    </div>
  );
}

export function Delivery({ order }) {
  const { t, variant, query, Button, money, date } = useDesk();
  const [mode, setMode] = useState(query.open === 'refuse' ? 'refuse' : '');
  const [reason, setReason] = useState('');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const { outcomes } = useRefusals();
  const result = outcomes[order.id];
  const split = variant === 'C';
  const refused = t('رفض عند الاستلام', 'Refused at delivery');
  const delivered = t('تم التسليم', 'Delivered');
  if (result)
    return (
      <section className="od-surface" role="status">
        <h3>
          {result.status === 'completed' ? delivered : t('مرفوض عند الاستلام', 'Refused at delivery')} ·{' '}
          {date(result.date)}
        </h3>
        {result.reason && <Reason parcel={result} />}
      </section>
    );

  if (order.status !== 'shipped') return null;

  function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (mode === 'refuse' && (!reason || !destination)) {
      event.currentTarget.querySelector(!reason ? 'input[type=radio]' : 'select')?.focus();
      return;
    }
    if (mode === 'deliver') recordOutcome(order, { status: 'completed' });
    else if (reason && destination)
      recordOutcome(order, { status: 'refused', reason, destination, note: note.trim() });
  }

  const form = (
    <form className="od-stack od-surface" onSubmit={submit} noValidate>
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
            {['defect', 'clear'].map((value) => (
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
                  <bdi dir="ltr">{money(order.shipping_fee)}</bdi>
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
              {destinations.map((value) => (
                <option key={value} value={value}>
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
        <Button type="submit">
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
      <div className={split ? 'od-decision' : 'od-line'}>
        <h3>{t('نتيجة التوصيل', 'Delivery outcome')}</h3>
        <div className="od-actions">
          <Button icon={Check} onClick={() => setMode('deliver')}>
            {delivered}
          </Button>
          <Button icon={Undo2} variant="outline" onClick={() => setMode('refuse')}>
            {refused}
          </Button>
        </div>
      </div>
      {mode &&
        (split ? (
          <Dialog title={mode === 'deliver' ? delivered : refused} close={() => setMode('')}>
            {form}
          </Dialog>
        ) : (
          form
        ))}
    </section>
  );
}

function Inspection({ parcel, close }) {
  const { t, variant, Button } = useDesk();
  const [units, setUnits] = useState(
    () => parcel.inspection || parcel.units.map(() => ({ condition: '', note: '' })),
  );
  const [index, setIndex] = useState(0);
  const [validate, setValidate] = useState(false);
  const single = variant === 'C' && !parcel.inspection;
  const choices = {
    sound: t('سليمة', 'Sellable'),
    damaged: t('تالفة', 'Damaged'),
    missing: t('ناقصة', 'Missing'),
  };
  const invalid = (unit) => !unit.condition || (unit.condition === 'missing' && !unit.note.trim());
  const done = units.filter((unit) => !invalid(unit)).length;
  function update(i, changes) {
    setUnits((old) => old.map((unit, n) => (n === i ? { ...unit, ...changes } : unit)));
  }
  function submit(event) {
    event.preventDefault();
    setValidate(true);
    const firstInvalid = single ? index : units.findIndex(invalid);
    if (firstInvalid >= 0 && invalid(units[firstInvalid])) {
      event.currentTarget
        .querySelector(
          units[firstInvalid].condition ? '[name="note-' + firstInvalid + '"]' : '[name="unit-' + firstInvalid + '"]',
        )
        ?.focus();
      return;
    }
    if (single && index < units.length - 1) {
      setValidate(false);
      setIndex(index + 1);
    } else if (done === units.length) recordInspection(parcel.id, units);
    else setIndex(units.findIndex(invalid));
  }
  return (
    <form className="od-stack od-surface" onSubmit={submit}>
      <div className="od-line">
        <Reason parcel={parcel} />
        <strong role="status">
          {t('تم الفحص', 'Inspected')}{' '}
          <bdi dir="ltr">
            {done} / {units.length}
          </bdi>
        </strong>
      </div>
      {!parcel.inspection && (
        <p className="od-muted">
          {t(
            'تعود السليمة للبيع في موقع الاستلام. تدخل التالفة سجل التالف، ولا تُضاف الناقصة إلى الرصيد.',
            'Sellable pieces return to stock here. Damaged pieces go to damaged inventory. Missing pieces stay out of stock.',
          )}
        </p>
      )}
      {parcel.units.map((name, i) => {
        if (single && i !== index) return null;
        const unit = units[i];
        return (
          <fieldset key={i} className="od-options" disabled={Boolean(parcel.inspection)}>
            <legend>
              {i + 1} · <bdi>{name}</bdi>
            </legend>
            {Object.entries(choices).map(([key, label]) => (
              <label key={key}>
                <input
                  type="radio"
                  name={'unit-' + i}
                  checked={unit.condition === key}
                  onChange={() => update(i, { condition: key, note: '' })}
                />
                {label}
              </label>
            ))}
            {unit.condition === 'missing' && (
              <label className="od-field">
                {t('ملاحظة النقص', 'Missing piece note')}
                <input
                  autoComplete="off"
                  name={'note-' + i}
                  dir="auto"
                  maxLength={1000}
                  value={unit.note}
                  onChange={(event) => update(i, { note: event.target.value })}
                />
              </label>
            )}
            {validate && invalid(unit) && (
              <p className="od-error" role="alert">
                {unit.condition
                  ? t('اكتب ملاحظة عن القطعة الناقصة', 'Add a note about the missing piece')
                  : t('اختر حالة القطعة', 'Select a condition')}
              </p>
            )}
          </fieldset>
        );
      })}
      <div className="od-line">
        {parcel.inspection ? (
          <strong role="status">{t('تم استلام الطرد', 'Parcel received')}</strong>
        ) : (
          <div className="od-actions">
            {single && index > 0 && (
              <Button variant="outline" onClick={() => setIndex(index - 1)}>
                {t('السابقة', 'Previous')}
              </Button>
            )}
            <Button type="submit">
              {single && index < units.length - 1
                ? t('القطعة التالية', 'Next piece')
                : t('تأكيد استلام الطرد', 'Confirm parcel receipt')}
            </Button>
          </div>
        )}
        <Button variant="outline" onClick={close}>
          {t('إغلاق', 'Close')}
        </Button>
      </div>
    </form>
  );
}

export function Parcels({ location, search = '' }) {
  const { t, variant, Button, query, change } = useDesk();
  const { parcels } = useRefusals();
  const online = location === 'online';
  const visible = parcels.filter(
    (p) =>
      (online || p.destination === location) &&
      [p.order_number, ...p.units, destinationName(p.destination, t)]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const pending = visible.filter((p) => !p.inspection);
  const received = visible.filter((p) => p.inspection);
  const selected = visible.find((p) => p.id === query.open);
  const dismiss = () => change({ open: null });
  const title = t('طرود مرفوضة عند الاستلام', 'Parcels refused at delivery');
  const waiting = t('بانتظار رجوع الطرد', 'Awaiting return');
  const complete = t('مستلمة', 'Received');
  const list = (rows) =>
    rows.length ? (
      rows.map((parcel) => {
        const canInspect = parcel.destination === location;
        return (
          <article className="od-parcel" key={parcel.id}>
            <div className="od-line">
              <div>
                <strong>
                  <bdi dir="ltr">{parcel.order_number}</bdi> · {parcel.units.length}{' '}
                  {parcel.units.length === 1 ? t('قطعة', 'piece') : t('قطع', 'pieces')}
                </strong>
                <Reason parcel={parcel} />
              </div>
              {variant !== 'C' && <span>{parcel.inspection ? complete : waiting}</span>}
              {(canInspect || parcel.inspection) && (
                <Button
                  variant="outline"
                  icon={PackageOpen}
                  onClick={() => change({ open: selected === parcel ? null : parcel.id })}
                >
                  {parcel.inspection ? t('نتيجة الفحص', 'View inspection') : t('استلام وفحص', 'Receive and inspect')}
                </Button>
              )}
            </div>
            {selected === parcel &&
              (canInspect || parcel.inspection) &&
              (variant === 'C' ? (
                <Dialog title={parcel.order_number} close={dismiss}>
                  <Inspection parcel={parcel} close={dismiss} />
                </Dialog>
              ) : (
                <Inspection parcel={parcel} close={dismiss} />
              ))}
          </article>
        );
      })
    ) : (
      <p className="od-muted">{t('لا توجد طرود', 'No parcels')}</p>
    );
  return (
    <section className="od-stack od-surface">
      <header className="od-line">
        <h2>{title}</h2>
        {!online && pending.length > 0 && (
          <strong className="od-actions" role="status">
            <Bell size={18} />
            {t('بطريقها إلى فرعك', 'On the way to your branch')} · {pending.length}
          </strong>
        )}
      </header>
      {variant === 'C' ? (
        <div className="od-pair">
          <section>
            <h3>
              {waiting} · {pending.length}
            </h3>
            {list(pending)}
          </section>
          <section>
            <h3>
              {complete} · {received.length}
            </h3>
            {list(received)}
          </section>
        </div>
      ) : visible.length ? (
        list(visible)
      ) : (
        <State />
      )}
    </section>
  );
}
