// The optional return request on a delivered order, for the «طلباتي» variants B and C
// (#250): the same request as variant A (one entry per unit, a reason each and an
// optional note), in Arabic and English. Shown only for delivered orders.
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useToast } from '../../../components/toastContext.js';
import { Button } from '../../../components/Button.jsx';
import { formatMoney, formatNumber } from '../format.js';
import { orderLines } from './orderCopy.js';
import styles from './ReturnRequest.module.css';

const COPY = {
  ar: {
    title: 'طلب إرجاع اختياري',
    intro: 'اختر المنتجات التي ترغب بمراجعتها في أحد الفروع. لا يؤكد هذا الطلب استلام المنتج أو ردّ المبلغ.',
    legend: 'اختر المنتجات وحدّد السبب لكل منتج',
    unit: (n, total) => `الوحدة ${n} من ${total}`,
    choose: (n, name) => `طلب إرجاع الوحدة ${n} من ${name}`,
    reason: 'سبب الطلب',
    reasonLabel: (n) => `سبب طلب الإرجاع للوحدة ${n}`,
    note: 'ملاحظة اختيارية',
    noteLabel: (n) => `ملاحظة الوحدة ${n}`,
    reasons: { customer_preference: 'رغبة الزبون', store_error: 'خطأ من المتجر', arrival_damage: 'تلف عند الوصول' },
    submit: 'إرسال طلب الإرجاع',
    noneSelected: 'اختر منتجًا واحدًا على الأقل لطلب الإرجاع.',
    failed: 'تعذّر إرسال الطلب. حدّث الصفحة وحاول مرة أخرى.',
    sent: (code) => `تم إرسال طلب الإرجاع. احتفظ بالمرجع ${code}.`,
    open: 'طلبك قيد المتابعة',
    last: 'آخر طلب إرجاع',
    reference: 'المرجع:',
    item: (n) => "، الوحدة " + n,
    itemStatus: {
      promised: 'متاح للإحضار لاحقاً', received: 'تم استلامه', retained: 'أُغلقت المتابعة', rejected: 'لم يُقبل', pending: 'بانتظار مراجعة الفرع',
    },
  },
  en: {
    title: 'Optional return request',
    intro: 'Choose the products you would like a branch to review. This request does not confirm that a product is received or a refund is made.',
    legend: 'Choose the products and give a reason for each',
    unit: (n, total) => `Unit ${n} of ${total}`,
    choose: (n, name) => `Return unit ${n} of ${name}`,
    reason: 'Reason',
    reasonLabel: (n) => `Return reason for unit ${n}`,
    note: 'Note (optional)',
    noteLabel: (n) => `Note for unit ${n}`,
    reasons: { customer_preference: 'Personal preference', store_error: 'Store error', arrival_damage: 'Damaged on arrival' },
    submit: 'Send return request',
    noneSelected: 'Choose at least one product to return.',
    failed: 'The request could not be sent. Refresh the page and try again.',
    sent: (code) => `Return request sent. Keep reference ${code}.`,
    open: 'Your request is being handled',
    last: 'Latest return request',
    reference: 'Reference:',
    item: (n) => ", unit " + n,
    itemStatus: {
      promised: 'To bring later', received: 'Received', retained: 'Follow-up closed', rejected: 'Not accepted', pending: 'Awaiting branch review',
    },
  },
};

export function ReturnRequest({ order, lang, submitReturn, headingId = 'return-request-heading' }) {
  const copy = COPY[lang];
  const { showToast } = useToast();
  const [selection, setSelection] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const request = order.return_request;
  const hasOpenRequest = request?.status === 'open';
  const lines = orderLines(order, lang);

  const updateUnit = (key, update) => {
    setError('');
    setSelection((current) => ({
      ...current,
      [key]: { reason: 'customer_preference', note: '', ...current[key], ...update },
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const items = Object.entries(selection)
      .filter(([, unit]) => unit.selected)
      .map(([key, unit]) => {
        const [productCartId, unitOrdinal] = key.split(':').map(Number);
        return { product_cart_id: productCartId, unit_ordinal: unitOrdinal, reason: unit.reason, note: unit.note.trim() || null };
      });
    if (!items.length) {
      setError(copy.noneSelected);
      return;
    }
    setSubmitting(true);
    setError('');
    setMessage('');
    const result = await submitReturn(items);
    setSubmitting(false);
    if (!result.ok) {
      showToast({ message: result.message || copy.failed, type: 'error' });
      return;
    }
    setSelection({});
    setMessage(copy.sent(result.request?.reference_code ?? ''));
  };

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <RotateCcw size={20} aria-hidden="true" />
        <div>
          <h2 id={headingId}>{copy.title}</h2>
          <p>{copy.intro}</p>
        </div>
      </div>

      {request ? (
        <div className={styles.status} role="status">
          <strong>{hasOpenRequest ? copy.open : copy.last}</strong>
          <span>{copy.reference} <bdi dir="ltr" className="tabular">{request.reference_code}</bdi></span>
          <ul>
            {(request.items ?? []).map((item) => (
              <li key={item.id}>
                <bdi>{item.product?.name}</bdi>{copy.item(formatNumber(item.unit_ordinal, lang))}
                <span className={styles.itemState}>{copy.itemStatus[item.status] ?? copy.itemStatus.pending}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!hasOpenRequest ? (
        <form className={styles.form} onSubmit={submit} noValidate>
          <fieldset className={styles.units}>
            <legend>{copy.legend}</legend>
            {lines.flatMap((line) => Array.from({ length: line.count }, (_, index) => {
              const ordinal = index + 1;
              const key = `${line.productCartId}:${ordinal}`;
              const unit = selection[key] ?? {};
              return (
                <div className={styles.unit} key={key} data-selected={unit.selected ? 'true' : undefined}>
                  <label className={styles.choice}>
                    <input
                      type="checkbox"
                      aria-label={copy.choose(formatNumber(ordinal, lang), line.name)}
                      checked={Boolean(unit.selected)}
                      onChange={(event) => updateUnit(key, { selected: event.target.checked })}
                    />
                    <span>
                      <strong><bdi>{line.name}</bdi></strong>
                      <small className="tabular">
                        {copy.unit(formatNumber(ordinal, lang), formatNumber(line.count, lang))} · <bdi>{formatMoney(line.unit, lang)}</bdi>
                      </small>
                    </span>
                  </label>
                  {unit.selected ? (
                    <div className={styles.fields}>
                      <label>
                        {copy.reason}
                        <select
                          aria-label={copy.reasonLabel(formatNumber(ordinal, lang))}
                          value={unit.reason || 'customer_preference'}
                          onChange={(event) => updateUnit(key, { reason: event.target.value })}
                        >
                          {Object.entries(copy.reasons).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {copy.note}
                        <textarea
                          dir="auto"
                          aria-label={copy.noteLabel(formatNumber(ordinal, lang))}
                          rows={2}
                          maxLength={1000}
                          value={unit.note || ''}
                          onChange={(event) => updateUnit(key, { note: event.target.value })}
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            }))}
          </fieldset>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          {message ? <p className={styles.success} role="status">{message}</p> : null}
          <Button type="submit" variant="outline" className="account-outline" loading={submitting} disabled={submitting}>
            {copy.submit}
          </Button>
        </form>
      ) : null}
    </section>
  );
}

export default ReturnRequest;
