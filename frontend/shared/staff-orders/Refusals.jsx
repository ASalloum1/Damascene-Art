import { useState } from 'react';
import { ArrowRight, Bell, Check, CheckCircle2, PackageOpen, Undo2 } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { State } from './Desk.jsx';
import { destinations, recordInspection, recordOutcome, useRefusals } from './prototypeOnlyRefusals.js';
import ProductLine from './ProductLine.jsx';
import './refusals.css';

export function RefusalCount({ email }) {
  const { counts } = useRefusals();
  const { t } = useDesk();
  const count = counts[email] ?? 0;
  return (
    <span className="refusal-count" data-flagged={count > 0}>
      <span>{t('مرات الرفض بلا عيب', 'Refusals without defect')}</span>
      <strong>{count}</strong>
    </span>
  );
}

function destinationName(value, t) {
  return value === 'online' ? t('المتجر الإلكتروني', 'Online store') : value;
}

function Reason({ parcel }) {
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

export function Delivery({ order }) {
  const { t, query, Button, date } = useDesk();
  const [mode, setMode] = useState(query.open === 'refuse' ? 'refuse' : '');
  const [reason, setReason] = useState('');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const { outcomes } = useRefusals();
  const result = outcomes[order.id];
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
        <Button size="sm" type="submit">
          {mode === 'deliver' ? t('تأكيد التسليم', 'Confirm delivery') : t('تسجيل الرفض', 'Record refusal')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setMode('')}>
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
          <Button size="sm" icon={Check} onClick={() => setMode('deliver')}>
            {delivered}
          </Button>
          <Button size="sm" icon={Undo2} variant="outline" onClick={() => setMode('refuse')}>
            {refused}
          </Button>
        </div>
      </div>
      {mode && form}
    </section>
  );
}

function Inspection({ parcel, close }) {
  const { t, Button } = useDesk();
  const [units, setUnits] = useState(
    () => parcel.inspection || parcel.units.map(() => ({ condition: '', note: '' })),
  );
  const [validate, setValidate] = useState(false);
  const choices = [
    ['sound', t('سليمة', 'Sellable')],
    ['damaged', t('تالفة', 'Damaged')],
    ['missing', t('ناقصة', 'Missing')],
  ];
  const invalid = (unit) => !unit.condition || (unit.condition === 'missing' && !unit.note.trim());
  const done = units.filter((unit) => !invalid(unit)).length;
  const counts = { sound: 0, damaged: 0, missing: 0 };
  for (const u of units) {
    if (u.condition && counts[u.condition] != null) counts[u.condition] += 1;
  }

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
    <section className="od-section-card parcel-inspect-card">
      <header className="od-card-head">
        <div className="od-card-head-title">
          <div className="od-actions">
            <h2>
              {t('فحص الطرد', 'Inspect parcel')} <bdi dir="ltr">{parcel.order_number}</bdi>
            </h2>
            <span className="od-status" data-status={parcel.inspection ? 'received' : 'reserved'}>
              {parcel.inspection ? t('تم استلام الطرد', 'Parcel received') : t('بانتظار الاستلام', 'Awaiting receipt')}
            </span>
          </div>
          <p className="od-card-desc">
            {parcel.reason === 'defect' ? t('سبب الرفض: فيه عيب', 'Reason: defective') : t('سبب الرفض: بلا عيب', 'Reason: no defect')}
            {' · '}
            <bdi>{destinationName(parcel.destination, t)}</bdi>
            {parcel.note ? <> · <bdi dir="auto">{parcel.note}</bdi></> : null}
          </p>
        </div>
        <button type="button" className="od-control parcel-back-btn" onClick={close}>
          <ArrowRight size={14} aria-hidden="true" />
          <span>{t('رجوع', 'Back')}</span>
        </button>
      </header>

      <form
        className="parcel-exam"
        data-edited={!parcel.inspection && units.some((u) => u.condition)}
        onSubmit={submit}
      >
        <div className="parcel-lines">
          {parcel.units.map((name, i) => {
            const unit = units[i];
            return (
              <div className="parcel-unit" key={i} data-condition={unit.condition || undefined}>
                <div className="parcel-unit-row">
                  <ProductLine item={{ name }}>
                    <small>
                      {t('القطعة', 'Piece')} {i + 1} {t('من', 'of')} {units.length}
                    </small>
                  </ProductLine>
                  <fieldset
                    className="parcel-condition-group"
                    aria-label={name + ' ' + (i + 1)}
                    disabled={Boolean(parcel.inspection)}
                  >
                    {choices.map(([key, choiceLabel]) => (
                      <label key={key} data-choice={key}>
                        <input
                          type="radio"
                          name={'unit-' + i}
                          checked={unit.condition === key}
                          onChange={() => update(i, { condition: key, note: '' })}
                        />
                        <span>{choiceLabel}</span>
                      </label>
                    ))}
                  </fieldset>
                </div>
                {unit.condition === 'missing' && (
                  <label className="od-field parcel-missing-note">
                    {t('ملاحظة النقص (مطلوبة)', 'Missing piece note (required)')}
                    <input
                      autoComplete="off"
                      name={'note-' + i}
                      dir="auto"
                      maxLength={1000}
                      placeholder={t('اذكر ما ينقص أو سبب الفقد…', 'Describe what is missing…')}
                      value={unit.note}
                      disabled={Boolean(parcel.inspection)}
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
              </div>
            );
          })}
        </div>

        <aside className="parcel-summary">
          <div className="od-line">
            <h3>{t('ملخّص الاستلام', 'Receipt summary')}</h3>
            <strong className="parcel-progress-tally" role="status">
              <bdi dir="ltr">
                {done} / {units.length}
              </bdi>
            </strong>
          </div>
          <progress aria-label={t('اكتمال الفحص', 'Inspection progress')} value={done} max={units.length} />
          <div className="parcel-tally-grid">
            <span className="parcel-tally-chip" data-tone="sound">
              {t('سليمة', 'Sellable')} <strong>{counts.sound}</strong>
            </span>
            <span className="parcel-tally-chip" data-tone="damaged">
              {t('تالفة', 'Damaged')} <strong>{counts.damaged}</strong>
            </span>
            <span className="parcel-tally-chip" data-tone="missing">
              {t('ناقصة', 'Missing')} <strong>{counts.missing}</strong>
            </span>
          </div>
          <p className="parcel-summary-note">
            {t(
              'تعود السليمة للبيع هنا، وتُعزل التالفة عن المتاح، وتُحفظ ملاحظة لكل قطعة ناقصة.',
              'Sellable pieces return to stock here, damaged pieces are isolated, and missing pieces require a note.',
            )}
          </p>
          {parcel.inspection ? (
            <div className="parcel-confirmed-badge" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <strong>{t('تم استلام الطرد وتسجيل الفحص', 'Parcel received and inspected')}</strong>
            </div>
          ) : (
            <Button type="submit">{t('تأكيد استلام الطرد', 'Confirm receipt')}</Button>
          )}
        </aside>
      </form>
    </section>
  );
}

export function Parcels({ location, search = '' }) {
  const { t, Button, query, change } = useDesk();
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
  const ordered = [...pending, ...received];
  const selected = ordered.find((p) => p.id === query.open);
  const dismiss = () => change({ open: null });
  const waiting = t('بانتظار رجوع الطرد', 'Awaiting return');
  const complete = t('مستلمة', 'Received');
  const inspect = selected && (selected.destination === location || selected.inspection);

  if (inspect) {
    return <Inspection key={selected.id} parcel={selected} close={dismiss} />;
  }

  return (
    <section className="od-section-card parcel-queue">
      <header className="od-card-head">
        <div className="od-card-head-title">
          <h2>
            {t('طرود مرفوضة عند الاستلام', 'Parcels refused at delivery')} <small>({visible.length})</small>
          </h2>
          <p className="od-card-desc">
            {online
              ? t(
                  'طلبات رفضها الزبون عند المندوب — استلم الطرود العائدة للأونلاين وافحص كل قطعة لإعادتها للمخزون أو عزل التالف.',
                  'Orders refused at the door — receive parcels returning online and inspect each piece to restock or isolate damage.',
                )
              : t(
                  'طرود مرفوضة عند الاستلام حُوّلت إلى فرعك — استلم الطرد من المندوب وافحص كل قطعة فيه.',
                  'Refused delivery parcels routed to your branch — receive them from the courier and inspect each piece.',
                )}
          </p>
        </div>
        {!online && pending.length > 0 && (
          <strong className="od-actions parcel-incoming-badge" role="status">
            <Bell size={15} aria-hidden="true" />
            {t('بطريقها إلى فرعك', 'On the way to your branch')} · {pending.length}
          </strong>
        )}
      </header>
      {visible.length ? (
        <div className="parcel-list">
          {ordered.map((parcel) => (
            <article key={parcel.id}>
              <header>
                <strong>
                  <bdi dir="ltr">{parcel.order_number}</bdi>
                </strong>
                <span className="od-status" data-status={parcel.inspection ? 'received' : 'reserved'}>
                  {parcel.inspection ? complete : waiting}
                </span>
              </header>
              <Reason parcel={parcel} />
              <div className="parcel-row-end">
                <span className="od-muted">
                  {parcel.units.length} {t('قطع', 'pcs')}
                </span>
                {(parcel.destination === location || parcel.inspection) && (
                  <Button size="sm" icon={PackageOpen} onClick={() => change({ open: parcel.id })}>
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
    </section>
  );
}
