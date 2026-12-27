import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, PackageOpen } from 'lucide-react';
import { useDesk } from './deskContext.js';
import ProductLine from './ProductLine.jsx';
import CourierPayment from '../CourierPayment.jsx';
import { countWords } from '../countWords.mjs';
import { focusWasLost } from '../focusWasLost.js';
import { formatMoney } from '../dailyWorkbenchHelpers.mjs';
import { isMoneyAmount } from '../moneyAmount.mjs';
import { toLatinDecimal } from '../toLatinDigits.mjs';
import EmptyState from '../ui/EmptyState.jsx';
import Hint from '../ui/Hint.jsx';
import Thumb from '../ui/Thumb.jsx';
import { destinationName } from './labels.js';
import { Reason } from './Refusals.jsx';
import styles from './Parcels.module.css';

// Ported from the approved #272 prototype (d247742b, frontend/shared/staff-orders/Refusals.jsx); its look follows #404.
// The API stores 'intact' for a piece that goes back on sale (#302); the page calls it 'sound'. Convert only here.
const toChoice = (condition) => (condition === 'intact' ? 'sound' : condition || '');
const toCondition = (choice) => (choice === 'sound' ? 'intact' : choice);
const invalid = (unit) => !unit.condition || (unit.condition === 'missing' && !unit.note.trim());

function Inspection({ parcel, close, receive, pending }) {
  const { t, Button, date } = useDesk();
  const received = Boolean(parcel.received_at);
  const [courierPaid, setCourierPaid] = useState('');
  const paymentErrorId = useId();
  const unitErrorId = useId();
  const maximum = parcel.courier_paid_max;
  const paymentValid = isMoneyAmount(courierPaid, { zero: true, max: maximum });
  const [units, setUnits] = useState(() =>
    parcel.units.map((unit) => ({ condition: toChoice(unit.condition), note: unit.note ?? '' })),
  );
  const [validate, setValidate] = useState(false);
  const choices = [
    ['sound', t('سليمة', 'Sellable')],
    ['damaged', t('تالفة', 'Damaged')],
    ['missing', t('ناقصة', 'Missing')],
  ];
  const done = units.filter((unit) => !invalid(unit)).length;
  // Inside an opened order it is one of the order's parts, and only tells the result.
  const Title = close ? 'h2' : 'h3';
  const title = useRef(null);
  // The button that opened it, or confirmed it, is gone. The reader hears which parcel this is.
  useEffect(() => { if (focusWasLost()) title.current?.focus({ preventScroll: true }); }, []);
  const agreed = parcel.agreed_shipping_price;
  const above = agreed != null && paymentValid ? Math.round((Number(courierPaid) - Number(agreed)) * 100) / 100 : 0;

  function update(i, changes) {
    setUnits((old) => old.map((unit, n) => (n === i ? { ...unit, ...changes } : unit)));
  }

  function submit(event) {
    event.preventDefault();
    setValidate(true);
    const first = units.findIndex(invalid);
    if (first >= 0) {
      event.currentTarget.querySelector(units[first].condition ? `[name="note-${first}"]` : `[name="unit-${first}"]`)?.focus();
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
    <section className={styles.card} data-part={close ? undefined : ''} data-record-pane aria-labelledby={`${unitErrorId}-title`}>
      <header className={styles.head}>
        {close ? (
          <button type="button" className={styles.back} onClick={close} aria-label={t('رجوع', 'Back')} title={t('رجوع', 'Back')}>
            <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
        <Title id={`${unitErrorId}-title`} ref={title} tabIndex={close ? -1 : undefined}>{t('فحص الطرد', 'Inspect parcel')} <bdi dir="ltr">{parcel.order_number}</bdi></Title>
        <span className="od-status" data-status={received ? 'received' : 'reserved'}>
          {received ? t('تم استلام الطرد', 'Parcel received') : t('بانتظار الاستلام', 'Awaiting receipt')}
        </span>
        <p className={styles.why}>
          {parcel.reason === 'defect' ? t('سبب الرفض: فيه عيب', 'Reason: defective') : t('سبب الرفض: بلا عيب', 'Reason: no defect')}
          {' · '}<bdi>{destinationName(parcel.destination, t)}</bdi>
          {received ? <> · {t('استلمه', 'Received by')} <bdi>{parcel.received_by?.name}</bdi> · <bdi dir="ltr">{date(parcel.received_at)}</bdi></> : null}
        </p>
        {parcel.note ? <p className={styles.said} dir="auto">{parcel.note}</p> : null}
      </header>

      <form className={styles.exam} noValidate data-parcel-exam
        data-edited={!received && (courierPaid !== '' || units.some((unit) => unit.condition))} onSubmit={submit}>
        <div className={styles.units}>
          {parcel.units.map((item, i) => {
            const unit = units[i];
            const name = item.product_name;
            const errorId = validate && invalid(unit) ? `${unitErrorId}-${i}` : undefined;
            return (
              <div className={styles.unit} key={item.product_cart_id + ':' + item.unit_ordinal}>
                <ProductLine item={{ name, image: item.product_image, product_id: item.product_id, unit_price: item.unit_price }}>
                  <small>{t('القطعة', 'Piece')} {i + 1} {t('من', 'of')} {units.length}</small>
                </ProductLine>
                <fieldset role="radiogroup" aria-label={name + ' ' + (i + 1)} aria-describedby={unit.condition ? undefined : errorId} disabled={received} data-condition-group>
                  {choices.map(([key, text]) => (
                    <label key={key} className={styles.answer}>
                      <input type="radio" name={'unit-' + i} checked={unit.condition === key} onChange={() => update(i, { condition: key, note: '' })} />
                      <span>{text}</span>
                    </label>
                  ))}
                </fieldset>
                {unit.condition === 'missing' ? (
                  <label className={styles.missing}>
                    {t('ملاحظة النقص (مطلوبة)', 'Missing piece note (required)')}
                    <input className={styles.field} autoComplete="off" name={'note-' + i} dir="auto" maxLength={1000} placeholder={t('اذكر ما ينقص أو سبب الفقد…', 'Describe what is missing…')}
                      value={unit.note} aria-invalid={Boolean(errorId)} aria-describedby={errorId} disabled={received} onChange={(event) => update(i, { note: event.target.value })} />
                  </label>
                ) : null}
                {errorId ? (
                  <p id={errorId} className={styles.wrong} role="alert">
                    {unit.condition ? t('اكتب ملاحظة عن القطعة الناقصة', 'Add a note about the missing piece') : t('اختر حالة القطعة', 'Select a condition')}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <aside className={styles.summary}>
          <div className={styles.tally}>
            <h3>{t('ملخّص الاستلام', 'Receipt summary')}</h3>
            <strong role="status"><bdi dir="ltr">{done} / {units.length}</bdi></strong>
            <progress aria-label={t('اكتمال الفحص', 'Inspection progress')} value={done} max={units.length} />
          </div>
          <dl>
            {choices.map(([key, text]) => (
              <div key={key}><dt>{text}</dt><dd>{units.filter((unit) => unit.condition === key).length}</dd></div>
            ))}
          </dl>
          {received ? (
            <>
              {parcel.courier_paid != null ? <p><CourierPayment amount={parcel.courier_paid} t={t} /></p> : null}
              <p className={styles.done} role="status">
                <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />{t('تم استلام الطرد وتسجيل الفحص', 'Parcel received and inspected')}
              </p>
            </>
          ) : (
            <>
              <p>
                {t(
                  'تعود السليمة للبيع هنا، وتُعزل التالفة عن المتاح، وتُحفظ ملاحظة لكل قطعة ناقصة.',
                  'Sellable pieces return to stock here, damaged pieces are isolated, and missing pieces require a note.',
                )}
              </p>
              <label className={styles.paid}>
                <span>{t('المبلغ المدفوع للمندوب', 'Amount paid to the courier')} (USD)</span>
                <input className={styles.field} name="courier_paid" autoComplete="off" dir="ltr" inputMode="decimal" required value={courierPaid} disabled={pending}
                  aria-invalid={validate && !paymentValid} aria-describedby={validate && !paymentValid ? paymentErrorId : undefined}
                  onChange={(event) => setCourierPaid(toLatinDecimal(event.target.value))} />
              </label>
              {agreed != null ? (
                <p>{t('سعر التوصيل المتفق عليه:', 'Agreed shipping price:')} <bdi dir="ltr">{formatMoney(agreed)}</bdi></p>
              ) : null}
              <p className={styles.above} role="status">
                {above > 0 ? <>{t('أعلى من السعر المتفق عليه بـ', 'Above the agreed price by')} <bdi dir="ltr">{formatMoney(above)}</bdi></> : null}
              </p>
              {validate && !paymentValid ? (
                <p className={styles.wrong} id={paymentErrorId} role="alert">
                  {courierPaid === ''
                    ? t('أدخل المبلغ المدفوع للمندوب، أو 0 إذا لم تدفع شيئاً.', 'Enter the amount paid to the courier, or 0 if you paid nothing.')
                    : t(`أدخل مبلغاً بين 0 و${maximum} بمنزلتين عشريتين على الأكثر.`, `Enter an amount from 0 to ${maximum} with up to two decimal places.`)}
                </p>
              ) : null}
              <Button type="submit" size="lg" loading={pending}>{t('تأكيد استلام الطرد', 'Confirm receipt')}</Button>
            </>
          )}
        </aside>
      </form>
    </section>
  );
}

/** The inspection result on a staff order (#302): the read-only `Inspection`, no new design. */
export function RefusalInspection({ order }) {
  if (!order.refusal?.received_at) return null;
  return <Inspection parcel={{ ...order.refusal, order_number: order.order_number }} />;
}

const PHOTOS = 3;

function Parcel({ parcel, open }) {
  const { t, english, Button, date } = useDesk();
  const names = [...new Set(parcel.units.map((unit) => unit.product_name))];
  const photos = names.slice(0, PHOTOS).map((name) => parcel.units.find((unit) => unit.product_name === name).product_image);
  return (
    <li className={styles.parcel} data-parcel={parcel.id}>
      <div className={styles.which}>
        <strong><bdi dir="ltr">{parcel.order_number}</bdi></strong>
        <span>{parcel.received_at ? t('استُلم', 'Received') : t('رُفض', 'Refused')} <bdi dir="ltr">{date(parcel.received_at ?? parcel.refused_at)}</bdi></span>
      </div>
      <div className={styles.inside}>
        <span className={styles.photos} aria-hidden="true">{photos.map((src, index) => <Thumb key={index} src={src} />)}</span>
        <span>
          <span className={styles.names}>{names.map((name, index) => <span key={name}>{index ? ' · ' : null}<bdi>{name}</bdi></span>)}</span>
          <small>{countWords('piece', parcel.units.length, english ? 'en' : 'ar')}</small>
        </span>
      </div>
      <Reason parcel={parcel} />
      {parcel.can_receive || parcel.received_at ? (
        <Button className={styles.open} variant="outline" icon={parcel.received_at ? undefined : PackageOpen} onClick={() => open(parcel)}
          aria-label={`${parcel.received_at ? t('نتيجة الفحص', 'View inspection') : t('استلام وفحص', 'Receive and inspect')} ${parcel.order_number}`}>
          {parcel.received_at ? t('نتيجة الفحص', 'View inspection') : t('استلام وفحص', 'Receive and inspect')}
        </Button>
      ) : null}
    </li>
  );
}

/** Refused parcels: those this person receives first, then those others receive, then the received ones. An opened one takes the list's place. */
export function Parcels({ location, parcels, search = '', receive, pending }) {
  const { t, query, change } = useDesk();
  const online = location === 'online';
  const list = useRef(null);
  const shown = useRef(null);
  const visible = parcels.filter((parcel) =>
    [parcel.order_number, ...parcel.units.map((unit) => unit.product_name), destinationName(parcel.destination, t)]
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const found = visible.find((parcel) => String(parcel.id) === query.open);
  const selected = found && (found.can_receive || found.received_at) ? found : null;
  const openId = selected?.id;
  // Back in the list the keyboard stands on the parcel that was open.
  useEffect(() => {
    if (openId) shown.current = openId;
    else if (shown.current && focusWasLost()) list.current?.querySelector(`[data-parcel="${shown.current}"] button`)?.focus();
  }, [openId]);
  if (selected) {
    return (
      <Inspection
        key={selected.id + ':' + (selected.received_at ?? '')}
        parcel={selected}
        close={() => change({ open: null })}
        receive={receive}
        pending={pending}
      />
    );
  }

  const waiting = visible.filter((parcel) => !parcel.received_at);
  const groups = [
    [online ? t('تعود إليك', 'Returning to you') : t('بطريقها إلى فرعك', 'On the way to your branch'), waiting.filter((parcel) => parcel.can_receive)],
    [t('تعود إلى الفروع', 'Returning to the branches'), waiting.filter((parcel) => !parcel.can_receive)],
    [t('مستلمة', 'Received'), visible.filter((parcel) => parcel.received_at)],
  ];
  return (
    <section className={styles.card} aria-labelledby="refused-parcels" ref={list}>
      <header className={styles.head}>
        <h2 id="refused-parcels">{t('طرود مرفوضة عند الاستلام', 'Parcels refused at delivery')}</h2>
        <Hint label={t('شرح الطرود المرفوضة', 'About refused parcels')}>
          <p>
            {online
              ? t(
                  'طلبات رفضها العميل عند المندوب: استلم الطرود العائدة للأونلاين وافحص كل قطعة لإعادتها للمخزون أو عزل التالف.',
                  'Orders refused at the door: receive parcels returning online and inspect each piece to restock or isolate damage.',
                )
              : t(
                  'طرود مرفوضة عند الاستلام حُوّلت إلى فرعك: استلم الطرد من المندوب وافحص كل قطعة فيه.',
                  'Refused delivery parcels routed to your branch: receive them from the courier and inspect each piece.',
                )}
          </p>
        </Hint>
      </header>
      {visible.length ? groups.map(([title, group]) => group.length ? (
        <div className={styles.group} key={title}>
          <h3>{title} <span>{group.length}</span></h3>
          <ul>{group.map((parcel) => <Parcel key={parcel.id} parcel={parcel} open={(one) => change({ open: String(one.id) })} />)}</ul>
        </div>
      ) : null) : (
        <EmptyState icon={PackageOpen} title={t('لا طرود هنا', 'No parcels here')}
          description={t('تظهر الطرود المرفوضة عند تسجيلها.', 'Refused parcels appear here once recorded.')} />
      )}
    </section>
  );
}
