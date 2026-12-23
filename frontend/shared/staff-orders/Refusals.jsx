import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Bell, Check, CheckCircle2, PackageOpen, Undo2 } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog, State } from './Desk.jsx';
import ProductLine from './ProductLine.jsx';
import { countWords } from '../countWords.mjs';
import CourierPayment from '../CourierPayment.jsx';
import { toLatinDecimal } from '../toLatinDigits.mjs';
import { formatMoney } from '../dailyWorkbenchHelpers.mjs';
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

function destinationName(destination, t) {
  return destination?.kind === 'online' ? t('المتجر الإلكتروني', 'Online Store') : destination?.name;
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
  const { t, query, change, Button, date, confirming } = useDesk();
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
            ? t('تأكيد استلام الزبون كامل الطلب اليوم؟', 'Confirm delivery of the entire order today?')
            : t(
                'تأكيد استلام الزبون كامل الطلب اليوم؟ تبدأ مهلة الإرجاع من تاريخ التسليم.',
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
          the Admin order window, which is itself a modal <dialog>, and keeps the form inside `.od`
          for the draft guard. It steps aside while the unsaved-changes question (a portal) is open. */}
      {mode && !confirming ? (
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

// The prototype keys an intact piece 'sound' (its CSS reads data-choice/data-tone='sound');
// the API stores 'intact' (#302). Convert only at the data boundary.
const toChoice = (condition) => (condition === 'intact' ? 'sound' : condition || '');
const toCondition = (choice) => (choice === 'sound' ? 'intact' : choice);

function Inspection({ parcel, close, receive, pending }) {
  const { t, Button, date } = useDesk();
  const received = Boolean(parcel.received_at);
  const [courierPaid, setCourierPaid] = useState('');
  const paymentErrorId = useId();
  const unitErrorId = useId();
  const maximum = parcel.courier_paid_max;
  const paymentValid = /^[0-9]+(?:\.[0-9]{1,2})?$/.test(courierPaid) && Number(courierPaid) <= Number(maximum);
  const [units, setUnits] = useState(() =>
    parcel.units.map((unit) => ({ condition: toChoice(unit.condition), note: unit.note ?? '' })),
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
    if (!paymentValid) {
      event.currentTarget.elements.namedItem('courier_paid')?.focus();
      return;
    }
    receive(parcel.id, {
      courier_paid: courierPaid,
      units: parcel.units.map((item, i) => ({
        product_cart_id: item.product_cart_id,
        unit_ordinal: item.unit_ordinal,
        condition: toCondition(units[i].condition),
        note: units[i].condition === 'missing' ? units[i].note.trim() : null,
      })),
    });
  }

  return (
    <section className="od-section-card parcel-inspect-card">
      <header className="od-card-head">
        <div className="od-card-head-title">
          <div className="od-actions">
            <h2>
              {t('فحص الطرد', 'Inspect parcel')} <bdi dir="ltr">{parcel.order_number}</bdi>
            </h2>
            <span className="od-status" data-status={received ? 'received' : 'reserved'}>
              {received ? t('تم استلام الطرد', 'Parcel received') : t('بانتظار الاستلام', 'Awaiting receipt')}
            </span>
          </div>
          <p className="od-card-desc">
            {parcel.reason === 'defect' ? t('سبب الرفض: فيه عيب', 'Reason: defective') : t('سبب الرفض: بلا عيب', 'Reason: no defect')}
            {' · '}
            <bdi>{destinationName(parcel.destination, t)}</bdi>
          </p>
          {parcel.note ? (
            <p className={close ? 'od-card-desc parcel-inspection-note' : 'od-card-desc'} dir="auto">{parcel.note}</p>
          ) : null}
          {received ? (
            <p className="od-card-desc">
              {t('استلمه', 'Received by')} <bdi>{parcel.received_by?.name}</bdi> · <bdi dir="ltr">{date(parcel.received_at)}</bdi>
            </p>
          ) : null}
        </div>
        {close ? (
          <button type="button" className="od-control parcel-back-btn" onClick={close}>
            <ArrowRight size={14} aria-hidden="true" />
            <span>{t('رجوع', 'Back')}</span>
          </button>
        ) : null}
      </header>

      <form
        className="parcel-exam"
        noValidate
        data-edited={!received && (courierPaid !== '' || units.some((u) => u.condition))}
        onSubmit={submit}
      >
        <div className="parcel-lines">
          {parcel.units.map((item, i) => {
            const unit = units[i];
            const name = item.product_name;
            const errorId = validate && invalid(unit) ? `${unitErrorId}-${i}` : undefined;
            return (
              <div className="parcel-unit" key={item.product_cart_id + ':' + item.unit_ordinal} data-condition={unit.condition || undefined}>
                <div className="parcel-unit-row">
                  <ProductLine item={{ name, image: item.product_image, product_id: item.product_id, unit_price: item.unit_price }}>
                    <small>
                      {t('القطعة', 'Piece')} {i + 1} {t('من', 'of')} {units.length}
                    </small>
                  </ProductLine>
                  <fieldset
                    className="parcel-condition-group"
                    role="radiogroup"
                    aria-label={name + ' ' + (i + 1)}
                    aria-describedby={unit.condition ? undefined : errorId}
                    disabled={received}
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
                      aria-invalid={Boolean(errorId)}
                      aria-describedby={errorId}
                      disabled={received}
                      onChange={(event) => update(i, { note: event.target.value })}
                    />
                  </label>
                )}
                {errorId && (
                  <p id={errorId} className="od-error" role="alert">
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
          {!received && (
            <>
              {parcel.agreed_shipping_price != null && (
                <p className="parcel-summary-note">
                  {t('سعر التوصيل المتفق عليه:', 'Agreed shipping price:')} <bdi dir="ltr">{formatMoney(parcel.agreed_shipping_price)}</bdi>
                </p>
              )}
              <label className="od-field">
                {t('المبلغ المدفوع للمندوب', 'Amount paid to the courier')} (USD)
                <input
                  name="courier_paid" autoComplete="off" dir="ltr" inputMode="decimal" required
                  value={courierPaid} disabled={pending}
                  aria-invalid={validate && !paymentValid}
                  aria-describedby={validate && !paymentValid ? paymentErrorId : undefined}
                  onChange={(event) => setCourierPaid(toLatinDecimal(event.target.value))}
                />
              </label>
              {validate && !paymentValid && (
                <p className="od-error" id={paymentErrorId} role="alert">
                  {courierPaid === ''
                    ? t('أدخل المبلغ المدفوع للمندوب، أو 0 إذا لم تدفع شيئاً.', 'Enter the amount paid to the courier, or 0 if you paid nothing.')
                    : t(`أدخل مبلغاً بين 0 و${maximum} بمنزلتين عشريتين على الأكثر.`, `Enter an amount from 0 to ${maximum} with up to two decimal places.`)}
                </p>
              )}
            </>
          )}
          {received && parcel.courier_paid != null && (
            <p className="parcel-summary-note"><CourierPayment amount={parcel.courier_paid} t={t} /></p>
          )}
          {received ? (
            <div className="parcel-confirmed-badge" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <strong>{t('تم استلام الطرد وتسجيل الفحص', 'Parcel received and inspected')}</strong>
            </div>
          ) : (
            <Button type="submit" disabled={pending}>
              {t('تأكيد استلام الطرد', 'Confirm receipt')}
            </Button>
          )}
        </aside>
      </form>
    </section>
  );
}

/** The inspection result on a staff order (#302): the read-only `Inspection` card, no new design. */
export function RefusalInspection({ order }) {
  if (!order.refusal?.received_at) return null;
  return <Inspection parcel={{ ...order.refusal, order_number: order.order_number }} />;
}

export function Parcels({ location, parcels, search = '', receive, pending }) {
  const { t, english, Button, query, change } = useDesk();
  const online = location === 'online';
  const visible = parcels.filter((p) =>
    [p.order_number, ...p.units.map((unit) => unit.product_name), destinationName(p.destination, t)]
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const pendingParcels = visible.filter((p) => !p.received_at);
  const received = visible.filter((p) => p.received_at);
  const ordered = [...pendingParcels, ...received];
  const selected = ordered.find((p) => String(p.id) === query.open);
  const dismiss = () => change({ open: null });
  const waiting = t('بانتظار رجوع الطرد', 'Awaiting return');
  const complete = t('مستلمة', 'Received');
  const inspect = selected && (selected.can_receive || selected.received_at);

  if (inspect) {
    return (
      <Inspection
        key={selected.id + ':' + (selected.received_at ?? '')}
        parcel={selected}
        close={dismiss}
        receive={receive}
        pending={pending}
      />
    );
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
                  'طلبات رفضها الزبون عند المندوب: استلم الطرود العائدة للأونلاين وافحص كل قطعة لإعادتها للمخزون أو عزل التالف.',
                  'Orders refused at the door: receive parcels returning online and inspect each piece to restock or isolate damage.',
                )
              : t(
                  'طرود مرفوضة عند الاستلام حُوّلت إلى فرعك: استلم الطرد من المندوب وافحص كل قطعة فيه.',
                  'Refused delivery parcels routed to your branch: receive them from the courier and inspect each piece.',
                )}
          </p>
        </div>
        {!online && pendingParcels.length > 0 && (
          <strong className="od-actions parcel-incoming-badge" role="status">
            <Bell size={15} aria-hidden="true" />
            {t('بطريقها إلى فرعك', 'On the way to your branch')} · {pendingParcels.length}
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
                <span className="od-status" data-status={parcel.received_at ? 'received' : 'reserved'}>
                  {parcel.received_at ? complete : waiting}
                </span>
              </header>
              <Reason parcel={parcel} />
              <div className="parcel-row-end">
                <span className="od-muted">
                  {countWords('piece', parcel.units.length, english ? 'en' : 'ar')}
                </span>
                {(parcel.can_receive || parcel.received_at) && (
                  <Button icon={PackageOpen} onClick={() => change({ open: String(parcel.id) })}>
                    {parcel.received_at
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
