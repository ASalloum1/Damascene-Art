import { useState } from 'react';
import { Bell, Check, PackageOpen, Undo2 } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog, State } from './Desk.jsx';
import { destinations, recordInspection, recordOutcome, useRefusals } from './prototypeOnlyRefusals.js';
import ProductLine from './ProductLine.jsx';
import './refusals.css';

export function RefusalCount({ email }) {
  const { counts } = useRefusals();
  const { t, variant } = useDesk();
  return (
    <span className={variant === 'E' ? 'refusal-stat' : 'refusal-count'}>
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
  const { t, variant, query, Button, date } = useDesk();
  const [mode, setMode] = useState(query.open === 'refuse' ? 'refuse' : '');
  const [reason, setReason] = useState('');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const { outcomes } = useRefusals();
  const result = outcomes[order.id];
  const review = variant === 'E';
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
      <div className="od-line delivery-actions">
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
        (review ? (
          <Dialog title={mode === 'deliver' ? delivered : refused} close={() => setMode('')}>
            <div className="refusal-review">
              <section>
                <h3>
                  <bdi dir="ltr">{order.order_number}</bdi>
                </h3>
                {order.items.map((item) => (
                  <ProductLine item={item} key={item.id} />
                ))}
              </section>
              {form}
            </div>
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
  const [validate, setValidate] = useState(false);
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
    const firstInvalid = units.findIndex(invalid);
    if (firstInvalid >= 0 && invalid(units[firstInvalid])) {
      event.currentTarget
        .querySelector(
          units[firstInvalid].condition
            ? '[name="note-' + firstInvalid + '"]'
            : '[name="unit-' + firstInvalid + '"]',
        )
        ?.focus();
      return;
    }
    if (done === units.length) recordInspection(parcel.id, units);
  }
  return (
    <form
      className="parcel-exam"
      data-edited={!parcel.inspection && units.some((u) => u.condition)}
      onSubmit={submit}
    >
      <div className="parcel-lines">
        {parcel.units.map((name, i) => {
          const unit = units[i];
          return (
            <div className="parcel-unit" key={i}>
              <ProductLine item={{ name }}>
                <small>
                  {t('القطعة', 'Piece')} {i + 1} {t('من', 'of')} {units.length}
                </small>
              </ProductLine>
              <fieldset
                className="od-options"
                aria-label={name + ' ' + (i + 1)}
                disabled={Boolean(parcel.inspection)}
              >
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
            </div>
          );
        })}
      </div>
      <aside>
        <h3>{t('ملخّص الاستلام', 'Receipt summary')}</h3>
        <Reason parcel={parcel} />
        <div role="status" className="od-line">
          <span>{t('تم الفحص', 'Inspected')}</span>
          <strong>
            <bdi dir="ltr">
              {done} / {units.length}
            </bdi>
          </strong>
        </div>
        <progress aria-label={t('اكتمال الفحص', 'Inspection progress')} value={done} max={units.length} />
        <p>
          {t(
            'تعود السليمة للبيع هنا، وتُعزل التالفة. سجّل ملاحظة لكل قطعة ناقصة.',
            'Sellable pieces return to stock here. Set damaged pieces aside. Add a note for each missing piece.',
          )}
        </p>
        <div className="od-actions">
          {parcel.inspection ? (
            <strong role="status">{t('تم استلام الطرد', 'Parcel received')}</strong>
          ) : (
            <Button type="submit">{t('تأكيد استلام الطرد', 'Confirm receipt')}</Button>
          )}
          <button type="button" className="parcel-close" onClick={close}>
            {variant === 'D' ? t('العودة إلى الطرود', 'Back to parcels') : t('إغلاق', 'Close')}
          </button>
        </div>
      </aside>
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
  const inspect = selected && (selected.destination === location || selected.inspection);
  const titleLine = (
    <header className="od-line">
      <h2>{title}</h2>
      {!online && pending.length > 0 && (
        <strong className="od-actions" role="status">
          <Bell size={18} aria-hidden="true" />
          {t('بطريقها إلى فرعك', 'On the way to your branch')} · {pending.length}
        </strong>
      )}
    </header>
  );
  if (inspect && variant === 'D')
    return (
      <section className="od-stack">
        <header className="od-line">
          <h2>
            {t('فحص الطرد', 'Inspect parcel')} <bdi dir="ltr">{selected.order_number}</bdi>
          </h2>
          <button className="od-link" onClick={dismiss}>
            {t('كل الطرود', 'All parcels')}
          </button>
        </header>
        <Inspection key={selected.id} parcel={selected} close={dismiss} />
      </section>
    );
  return (
    <section className="od-stack parcel-queue">
      {titleLine}
      {visible.length ? (
        <div className="parcel-list">
          {[...pending, ...received].map((parcel) => (
            <article key={parcel.id}>
              <header className="od-line">
                <strong>
                  <bdi dir="ltr">{parcel.order_number}</bdi>
                </strong>
                <span className="od-status" data-status={parcel.inspection ? 'received' : 'reserved'}>
                  {parcel.inspection ? complete : waiting}
                </span>
              </header>
              {variant === 'E' && (
                <div>
                  {[...new Set(parcel.units)].map((name) => (
                    <ProductLine
                      key={name}
                      item={{ name, quantity: parcel.units.filter((unit) => unit === name).length }}
                    />
                  ))}
                </div>
              )}
              <Reason parcel={parcel} />
              <div className="od-line">
                <span>
                  {parcel.units.length} {t('قطع', 'pcs')}
                </span>
                {(parcel.destination === location || parcel.inspection) && (
                  <Button icon={PackageOpen} onClick={() => change({ open: parcel.id })}>
                    {parcel.inspection
                      ? t('نتيجة الفحص', 'View inspection')
                      : t('استلام وفحص', 'Receive and inspect')}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <State
          empty={t(
            'لا طرود هنا. تظهر الطرود المرفوضة عند تسجيلها.',
            'Refused parcels will appear here once recorded.',
          )}
        />
      )}
      {inspect && (
        <Dialog title={selected.order_number} close={dismiss}>
          <Inspection key={selected.id} parcel={selected} close={dismiss} />
        </Dialog>
      )}
    </section>
  );
}
