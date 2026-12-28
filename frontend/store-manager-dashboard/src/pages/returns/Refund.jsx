import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { countWords } from '../../../../shared/countWords.mjs';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Thumb from '../../../../shared/ui/Thumb.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import EnterKey from '../pos/EnterKey.jsx';
import { refundPreview } from '../returnVisit.js';
import styles from './Refund.module.css';

const withKeyboard = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

function refundStatus(t, paid, noRefund, actualPaid) {
  if (noRefund) {
    return paid
      ? t('تم تسجيل القرارات دون صرف مبلغ.', 'Decisions recorded without payment.')
      : t('راجع القرارات قبل تسجيلها.', 'Review the decisions before recording them.');
  }
  if (!paid) return null;
  return Number(actualPaid) === 0
    ? t('تم تسجيل الاستلام بلا صرف.', 'Receipt recorded without payment.')
    : t('تم تسليم المبلغ وتسجيل الاستلام في المخزون.', 'Refund paid and inventory updated.');
}

function excludedPieces(t, items, count) {
  const promised = items.filter((item) => item.decision === 'promised').length;
  if (promised > 0 && promised < count) {
    return t(
      `${countWords('rejectedPiece', count - promised)} و${countWords('promisedPiece', promised)} خارج الفاتورة.`,
      `${countWords('rejectedPiece', count - promised, 'en')} and ${countWords('promisedPiece', promised, 'en')} excluded.`,
    );
  }
  const kind = promised === 0 ? 'rejectedPiece' : 'promisedPiece';
  return t(`${countWords(kind, count)} خارج الفاتورة.`, `${countWords(kind, count, 'en')} excluded.`);
}

function Accepted({ item }) {
  const { t, money, catalog } = useDesk();
  const { product_id: id, name, image, product_image: photo } = item.snapshot;
  return (
    <li>
      <Thumb src={resolveImageUrl(image ?? photo ?? catalog.get(id ?? name)?.image)} />
      <span className={styles.words}>
        <strong><bdi>{name}</bdi></strong>
        <span>
          {t('القطعة ', 'Piece ')}<bdi>{item.unit_ordinal}</bdi> · {item.decision === 'accepted_damaged' ? t('تالفة', 'Damaged') : t('سليمة', 'Sellable')}
        </span>
      </span>
      <strong className={styles.amount}><bdi dir="ltr">{money(item.refund_amount ?? item.refundable_amount)}</bdi></strong>
    </li>
  );
}

/**
 * The last look before the money leaves the drawer. It stays open on what was paid until the manager closes it; the
 * caller may close it by itself when there is nothing more to read.
 *
 * @param {[string, string][]} [reasons] — an online order's return says why; an in-store one does not ask
 */
export default function Refund({ order, visit, reasons, busy, onClose, onPay, changed, setChanged }) {
  const { t, money, english, theme } = useDesk();
  const pay = useRef(null);
  const reasonField = useRef(null);
  const { reason, accepted, merchandiseCents, shipping, payout } = refundPreview(visit, changed);
  const [note, setNote] = useState(() =>
    new Set(visit.items.map((i) => i.note)).size === 1 ? (visit.items[0]?.note ?? '') : '',
  );
  const paid = visit.status === 'confirmed';
  const locked = paid || busy;
  const others = visit.items.length - accepted.length;
  const noRefund = accepted.length === 0;
  const status = refundStatus(t, paid, noRefund, visit.actual_paid);
  const error = !visit.preview_valid
    ? t('تغيّرت حالة القطع. أغلق النافذة وراجع القطع.', 'The items changed. Close this window and review the pieces.')
    : payout > Math.max(0, order.treasury_balance)
      ? t('المبلغ أكبر من رصيد خزينة الفرع الحالي.', 'Payout exceeds the current cash balance.')
      : '';
  const close = () => {
    if (!busy || paid) onClose(changed);
  };

  return (
    <Modal
      isOpen
      onClose={busy && !paid ? undefined : close}
      title={t('ردّ المبلغ', 'Refund')}
      subtitle={<><bdi>{countWords('piece', accepted.length, english ? 'en' : 'ar')}</bdi> · <bdi dir="ltr">{order.sale_number ?? order.order_number}</bdi></>}
      size="xl"
      theme={theme}
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={t('إغلاق', 'Close')}
      closeOnBackdrop={false}
      // The reason is the one thing left to say about an online return; without it Enter pays.
      initialFocus={reasons ? reasonField : pay}
      footer={(
        <div className={styles.actions}>
          {paid ? <Button size="lg" onClick={close}>{t('إغلاق', 'Close')}</Button> : (
            <>
              <Button variant="ghost" size="lg" disabled={busy} onClick={close}>{t('العودة لتعديل القطع', 'Back to the pieces')}</Button>
              <Button ref={pay} size="lg" icon={Check} loading={busy} disabled={locked || Boolean(error)} onClick={() => onPay(visit, payout, changed)}>
                {noRefund ? t('تسجيل القرارات', 'Record decisions') : <>{t('ردّ', 'Pay')} <bdi dir="ltr">{money(payout)}</bdi> {t('للعميل', 'to the customer')}</>}
                {!reasons && withKeyboard() ? <EnterKey /> : null}
              </Button>
            </>
          )}
        </div>
      )}
    >
      <div className={styles.content} data-edited={!paid && Object.keys(changed).length > 0}>
        <section className={styles.items}>
          {status ? <p className={styles.status} data-paid={paid || undefined} role="status">{status}</p> : null}
          {noRefund ? null : (
            <ul aria-label={t('بنود فاتورة الإرجاع', 'Return invoice lines')}>
              {accepted.map((item) => <Accepted key={item.id} item={item} />)}
            </ul>
          )}
          {others > 0 ? <p className={styles.others}>{excludedPieces(t, visit.items, others)}</p> : null}
        </section>
        <div className={styles.settle}>
          <section className={styles.ledger} aria-label={t('ملخّص الصرف', 'Payout summary')}>
            <p className={styles.total}>
              <span>{t('المبلغ المُعاد للعميل', 'Refunded to customer')}</span>
              <strong id="refunded-amount" aria-live="polite"><bdi dir="ltr">{money(payout)}</bdi></strong>
            </p>
            <dl>
              {shipping > 0 ? (
                <>
                  <div><dt>{t('قيمة القطع المقبولة', 'Accepted pieces value')}</dt><dd id="refund-total"><bdi dir="ltr">{money(merchandiseCents / 100)}</bdi></dd></div>
                  <div><dt>{t('ردّ تكلفة الشحن', 'Shipping refund')}</dt><dd><bdi dir="ltr">{money(shipping)}</bdi></dd></div>
                </>
              ) : null}
              <div><dt>{t('رصيد الخزينة الحالي', 'Current cash balance')}</dt><dd><bdi dir="ltr">{money(order.treasury_balance)}</bdi></dd></div>
            </dl>
            {!paid && error ? <p className={styles.error} role="alert">{error}</p> : null}
          </section>
          {reasons ? (
            <div className={styles.cause}>
              <label htmlFor="refund-reason">{t('سبب الإرجاع', 'Return reason')}</label>
              <select id="refund-reason" className={styles.input} name="reason" ref={reasonField} autoComplete="off" disabled={locked} value={reason}
                onChange={(event) => {
                  setChanged({ ...changed, reason: event.target.value });
                  if (event.target.value === 'other') document.getElementById('manager-note')?.focus();
                }}>
                {!reason ? <option value="" disabled>{t('أسباب مختلفة', 'Multiple reasons')}</option> : null}
                {reasons.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
              <label htmlFor="manager-note">
                {reason === 'other' ? t('تفاصيل السبب (اختياري)', 'Reason details (optional)') : t('ملاحظة المدير (اختيارية)', 'Manager note (optional)')}
              </label>
              <textarea id="manager-note" className={`growing-note ${styles.input}`} name="note" dir="auto" rows={1} maxLength={280} autoComplete="off" disabled={locked}
                placeholder={t('اكتب توضيحًا مختصرًا', 'Add a short explanation…')} value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setChanged({ ...changed, note: event.target.value.trim() || null });
                }} />
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
