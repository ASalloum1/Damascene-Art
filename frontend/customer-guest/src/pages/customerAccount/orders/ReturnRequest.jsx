// Optional return requests for delivered orders, with a reason and note for each selected unit.
import { useId, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useToast } from '../../../components/toastContext.js';
import { Button } from '../../../components/Button.jsx';
import Modal from '../../../components/Modal.jsx';
import { formatNumber, useAccountLanguage } from '../format.js';
import { orderLines } from './orderCopy.js';
import { returnWindowEndedText } from './useOrders.js';
import { SharedReturn } from './returns/SharedReturn.jsx';
import styles from './ReturnRequest.module.css';

const COPY = {
  ar: {
    title: 'طلب إرجاع اختياري',
    intro: 'اختر المنتجات التي ترغب بمراجعتها في أحد الفروع. لا يؤكد هذا الطلب استلام المنتج أو ردّ المبلغ.',
    legend: 'اختر المنتجات وحدّد السبب لكل منتج',
    unit: (n, total) => `الوحدة ${n} من ${total}`,
    choose: (n, name) => `طلب إرجاع الوحدة ${n} من ${name}`,
    close: 'إغلاق',
    sending: 'جارٍ إرسال الطلب…',
    reason: 'سبب الطلب',
    chooseReason: 'اختر السبب…',
    missingReason: 'حدّد سبب الإرجاع لهذه الوحدة.',
    reasonLabel: (n) => `سبب طلب الإرجاع للوحدة ${n}`,
    note: 'ملاحظة اختيارية',
    noteLabel: (n) => `ملاحظة الوحدة ${n}`,
    reasons: { customer_preference: 'رغبة الزبون', store_error: 'خطأ من المتجر', arrival_damage: 'تلف عند الوصول' },
    submit: 'إرسال طلب الإرجاع',
    noneSelected: 'اختر منتجًا واحدًا على الأقل لطلب الإرجاع.',
    failed: 'تعذّر إرسال الطلب. حدّث الصفحة ثم أعد المحاولة.',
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
    close: 'Close',
    sending: 'Sending request…',
    reason: 'Reason',
    chooseReason: 'Choose a reason…',
    missingReason: 'Choose a reason for returning this unit.',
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

export function ReturnRequest({ order, lang, submitReturn }) {
  const copy = COPY[lang];
  const { theme } = useAccountLanguage();
  const { showToast } = useToast();
  const formId = useId();
  const firstUnit = useRef(null);
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState({});
  const [noneSelected, setNoneSelected] = useState(false);
  const [validateReasons, setValidateReasons] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const request = order.return_request;
  const hasOpenRequest = request?.status === 'open';
  // A delivered order can be requested for return until its 3-day window ends (#297); a returned
  // order keeps its request view only.
  const returnWindow = order.status === 'completed' ? order.return_window : null;
  const windowEnded = returnWindow?.open === false && Boolean(returnWindow.ends_on);

  // A unit a branch already accepted back is not offered again (#297, owner 2026-12-18).
  const rows = open ? orderLines(order, lang).flatMap((line) =>
    Array.from({ length: line.count }, (_, index) => index + 1)
      .filter((ordinal) => !line.returnedOrdinals.includes(ordinal))
      .map((ordinal) => {
        const id = `${line.productCartId}:${ordinal}`;
        return {
          id, line, unit: selection[id] ?? {},
          number: formatNumber(ordinal, lang), total: formatNumber(line.count, lang),
        };
      }),
  ).map((row, index) => ({ ...row, first: index === 0 })) : [];

  const updateUnit = (key, update) => {
    setNoneSelected(false);
    setSelection((current) => ({
      ...current,
      [key]: { ...current[key], ...update },
    }));
  };

  const fields = { rows, copy, lang, firstUnit, formId, updateUnit, validateReasons };

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const items = Object.entries(selection)
      .filter(([, unit]) => unit.selected)
      .map(([key, unit]) => {
        const [productCartId, unitOrdinal] = key.split(':').map(Number);
        return { product_cart_id: productCartId, unit_ordinal: unitOrdinal, reason: unit.reason, note: unit.note?.trim() || null };
      });
    if (!items.length) {
      setNoneSelected(true);
      firstUnit.current?.focus();
      return;
    }
    if (items.some((item) => !item.reason)) {
      setValidateReasons(true);
      event.currentTarget.querySelector('select:invalid')?.focus();
      return;
    }
    setSubmitting(true);
    const result = await submitReturn(items);
    setSubmitting(false);
    if (!result.ok) {
      // A refused submit is an operation error, so the app's toast tells it (ADR 0034);
      // the dialog stays open with the person's choices for another try.
      showToast({ message: result.message || copy.failed, type: 'error' });
      if (result.returnWindow) setOpen(false);
      return;
    }
    setSelection({});
    setValidateReasons(false);
    setOpen(false);
    showToast({ message: copy.sent(result.request.reference_code), type: 'success' });
  };

  return (
    <div className={styles.section}>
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

      {windowEnded ? (
        <p className={styles.intro}>{returnWindowEndedText(returnWindow.ends_on, lang)}</p>
      ) : null}
      {!hasOpenRequest && returnWindow?.open === true ? (
        <Button
          className={styles.trigger}
          variant="outline"
          size="lg"
          icon={<RotateCcw size={20} aria-hidden="true" />}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {copy.title}
        </Button>
      ) : null}
      <Modal
        isOpen={open}
        title={copy.title}
        size="lg"
        closeLabel={copy.close}
        onClose={() => setOpen(false)}
        initialFocusRef={firstUnit}
        surfaceClassName={`account-surface ${styles.returnSurface}`}
        theme={theme}
        footer={
          <div className={styles.actions}>
            {noneSelected ? <p className={styles.error} role="alert">{copy.noneSelected}</p> : null}
            <Button type="submit" form={formId} loading={submitting} disabled={submitting}>
              {submitting ? copy.sending : copy.submit}
            </Button>
          </div>
        }
      >
        <form id={formId} className={styles.form} onSubmit={submit} noValidate autoComplete="off">
          <p className={styles.intro}>{copy.intro}</p>
          <fieldset className={styles.units} disabled={submitting}>
            <legend>{copy.legend}</legend>
            <SharedReturn {...fields} />
          </fieldset>
        </form>
      </Modal>
    </div>
  );
}

export default ReturnRequest;
