// #63 in-store-return and refund-A, 56f677bd. refund-A includes the receipt
// and adds the row hit area, pending lock and check mark to the original draw().
// Owner, #272 round 6: piece choices are toggle buttons, the summary aside is gone,
// «تأكيد القرار» sits under the pieces, and the refund opens as a popup laid out
// like the in-store sale invoice (PosSalesPage) with a manually entered amount.
import { useRef, useState } from 'react';
import { Check, ImageOff, Undo2 } from 'lucide-react';
import { ProductPhoto } from '../../../shared/staff-orders/ProductLine.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import pos from './PosSalesPage.module.css';
import './approved-return.css';
import './receipt.css';
import { toLatinNum } from '../utils/formatters.js';

function Piece({ entry, index, locked, toggle, update, requestReasons }) {
  const { t, money } = useDesk();
  const { line, unit, value, complete, request } = entry;
  const selected = Boolean(value.selected && !locked);
  const product = line.snapshot;
  const disabled = locked || complete;
  const id = 'unit-' + index;
  const title = product.name;
  const ordinal = line.quantity > 1 ? t('، القطعة ', ', piece ') + unit.unit_ordinal : '';
  const options = [
    [
      'condition',
      t('حالة القطعة', 'Piece condition'),
      [
        ['good', t('سليمة', 'Sellable')],
        ['damaged', t('تالفة', 'Damaged')],
        ...(!line.sale && !unit.open_promise_item_id ? [['promise', t('إحضار لاحقاً', 'Bring later')]] : []),
      ],
    ],
  ];
  if (value.condition === 'good' || value.condition === 'damaged') {
    options.push([
      'choice',
      t('قرارك', 'Your decision'),
      [
        ['accept', t('قبول الإرجاع', 'Accept return')],
        ['reject', t('رفض الإرجاع', 'Reject return')],
      ],
    ]);
  }
  function choose(key, option) {
    if (value[key] === option) return;
    if (key === 'condition') {
      update(entry.key, { condition: option, choice: '', decision: option === 'promise' ? 'promised' : '' });
      return;
    }
    const decision = option === 'reject' ? 'rejected'
      : value.condition === 'good' ? 'accepted_sellable' : 'accepted_damaged';
    update(entry.key, { choice: option, decision, fulfills_visit_item_id: unit.open_promise_item_id ?? null });
  }
  return (
    <article
      className="piece"
      id={'piece-' + index}
      data-selected={selected}
      data-complete={complete}
      onClick={(event) => {
        if (!disabled && !event.target.closest('input,button,label,.form-row,dialog'))
          toggle(line, unit, !selected);
      }}
    >
      <input
        type="checkbox"
        name={id}
        id={id}
        checked={selected}
        disabled={disabled}
        onChange={(event) => toggle(line, unit, event.target.checked)}
      />
      <ProductPhoto item={product} />
      <div>
        <h3>
          <label htmlFor={id}>
            <bdi>{title}</bdi>
            {ordinal}
          </label>
          {(complete || (locked && value.decision?.startsWith('accepted'))) && (
            <Check className="return-check" size={20} aria-label={t('مقبولة للإرجاع', 'Accepted')} />
          )}
          <bdi dir="ltr">{money(unit.gross_unit_amount)}</bdi>
        </h3>
        <p className="muted">
          {line.sale && <>{t('الكمية', 'Quantity')} <bdi>{line.quantity}</bdi> · {t('نصيب القطعة', 'Unit share')} <bdi dir="ltr">{money(unit.share)}</bdi></>}
          <bdi>
            {typeof product.specifications === 'string'
              ? product.specifications
              : (product.category?.name ?? product.code)}
          </bdi>
          {request && (
            <>
              {' '}
              {requestReasons[request.reason]} <bdi dir="auto">{request.note}</bdi>
            </>
          )}
          {unit.open_promise_item_id && t(' · قطعة موعودة', ' · Promised piece')}
        </p>
        <div className="form-row" hidden={!selected}>
          {options.map(([key, text, choices]) => (
            <div key={key} className="choice-group" role="group" aria-labelledby={key + '-label-' + index}>
              <span className="choice-legend" id={key + '-label-' + index}>
                {text}
              </span>
              <div className="choice-toggles">
                {choices.map(([option, name]) => (
                  <button
                    key={option}
                    type="button"
                    className="choice-toggle"
                    data-choice={option}
                    aria-pressed={value[key] === option}
                    aria-label={name + ' ' + title + ordinal}
                    onClick={() => choose(key, option)}
                  >
                    {value[key] === option && <Check size={15} aria-hidden="true" />}
                    {name}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {entry.amountControl}
        </div>
        {complete && <p className="status">{t('تم استلامها', 'Received')}</p>}
      </div>
    </article>
  );
}

export function OrderLookupStatus({ error, order, missing, setMissing }) {
  const { t } = useDesk();
  return (
    <>
      <button type="button" className="text-button" id="missing" onClick={() => setMissing(!missing)}>
        {t('الزبون بلا رقم طلب', 'Customer has no order number')}
      </button>
      <p id="lookup-status" role={error ? 'alert' : 'status'}>
        {error ||
          (missing
            ? t(
                'اطلب من الزبون فتح الطلب من حسابه أو إحضار الإيصال.',
                'Ask the customer to open their order or bring the receipt.',
              )
            : order && t('طلب مسلّم للزبون.', 'Order delivered to the customer.'))}
      </p>
    </>
  );
}

export default function ReturnReceipt({
  beforeSearch,
  search,
  title,
  store,
  orderNumber,
  onNumber,
  lookup,
  searching,
  error,
  order,
  units,
  busy,
  toggleAll,
  toggle,
  update,
  commit,
  notice,
  requestReasons,
  locked,
  children,
}) {
  const { t, dark } = useDesk();
  const [missing, setMissing] = useState(false);
  const decisionBar = useRef(null);
  const commitButton = useRef(null);
  const chosen = units.filter((u) => u.value.selected && !u.complete && !locked);
  const incomplete = chosen.filter(({ value, invalid }) => !value.condition || !value.decision || invalid);
  const ready = chosen.length > 0 && !incomplete.length;
  const remaining = units.filter((u) => !u.complete);
  const hint = locked
    ? t('القرار مفتوح في نافذة ردّ المبلغ.', 'The decision is open in the refund window.')
    : !chosen.length
      ? t('اختر قطعة أو أكثر من الإيصال.', 'Choose one or more pieces from the receipt.')
      : ready
        ? t('كل القطع جاهزة. راجع القرارات ثم أكّد.', 'All pieces are ready. Review your decisions and confirm.')
        : t(
            'بقي استكمال ' + incomplete.length + ' من ' + chosen.length + ' قطع مختارة.',
            incomplete.length + ' of ' + chosen.length + ' pieces need a decision.',
          );
  return (
    <div className="receipt63" data-dark={dark}>
      <div className="shell">
        <div className="heading">
          <div>
            <h2>{title ?? t('استلام الإرجاع', 'Receive return')}</h2>
            <p>
              <bdi>{store}</bdi> ·{' '}
              {t(
                'اختر القطع الموجودة أمامك وسجّل قرارك لكل قطعة.',
                'Select the pieces in front of you and record a decision for each one.',
              )}
            </p>
          </div>
        </div>
        <div className="workspace">
          {beforeSearch}
          {search ?? <section className="search">
            <form
              id="lookup"
              onSubmit={(event) => {
                setMissing(false);
                lookup(event);
              }}
            >
              <label htmlFor="number">
                {t('رقم الطلب من إيصال الزبون', 'Order number on the customer receipt')}
              </label>
              <div className="lookup">
                <input
                  id="number"
                  spellCheck={false}
                  dir="ltr"
                  name="order"
                  autoComplete="off"
                  value={orderNumber}
                  onChange={(event) => {
                    onNumber(event.target.value);
                    setMissing(false);
                  }}
                  aria-invalid={Boolean(error)}
                  aria-describedby="lookup-status"
                />
                <button className="primary" disabled={busy || searching}>
                  {searching ? t('جارٍ البحث…', 'Looking up…') : t('فتح الطلب', 'Open order')}
                </button>
              </div>
            </form>
            <OrderLookupStatus {...{ error, order, missing, setMissing }} />
          </section>}
          <section id="order" hidden={!order}>
            <div className="order-title">
              <div>
                <h3>
                  {order?.sale_number ? t('قطع الفاتورة', 'Invoice items') : t('قطع الطلب', 'Order items')} <bdi dir="ltr">{order?.sale_number ?? order?.order_number}</bdi>
                </h3>
                {order?.return_request && (
                  <p className="muted">
                    {t('طلب إرجاع مرتبط', 'Linked return request')}{' '}
                    <bdi dir="ltr">{order.return_request.reference_code}</bdi>
                  </p>
                )}
              </div>
              <button type="button" id="all" disabled={!remaining.length || locked || busy} onClick={toggleAll}>
                {chosen.length && chosen.length === remaining.length
                  ? t('إلغاء تحديد الكل', 'Clear selection')
                  : t('تحديد الكل', 'Select all')}
              </button>
            </div>
            <div id="pieces">
              {units.map((entry, index) => (
                <Piece key={entry.key} {...{ entry, index, locked, toggle, update, requestReasons }} />
              ))}
            </div>
            {!order?.sale_number && <p className="muted piece-note">
              {t(
                'قارن الصور بقطع الزبون. عند قبول قطعة تالفة، تُعزل عن البيع.',
                'Compare the photos with the pieces. Accepted damaged items stay out of saleable stock.',
              )}
            </p>}
            <div className="decision-bar" ref={decisionBar}>
              <div className="decision-status">
                <p>
                  <strong id="count">{chosen.length}</strong>{' '}
                  {t('قطع محددة،', 'selected,')} {chosen.length - incomplete.length} {t('جاهزة', 'ready')}
                </p>
                <progress
                  id="review-progress"
                  aria-label={t('اكتمال قرارات القطع', 'Inspection progress')}
                  max={Math.max(1, chosen.length)}
                  value={chosen.length - incomplete.length}
                />
                <p id="hint" className="muted">
                  {hint}
                </p>
              </div>
              <button type="button" id="commit" ref={commitButton} disabled={busy || locked || !ready} onClick={commit}>
                <Check size={16} aria-hidden="true" />
                {t('تأكيد القرار', 'Confirm decision')}
              </button>
            </div>
          </section>
          {/* in-store-return prototype: a fixed bar on narrow screens (CSS in approved-return.css)
              that counts the chosen pieces and jumps to the decision. */}
          <nav className="mobile-review" aria-label={t('مراجعة الاختيارات', 'Review selections')} hidden={!chosen.length}>
            <span>
              {t(
                chosen.length + ' قطع مختارة، ' + (chosen.length - incomplete.length) + ' جاهزة',
                chosen.length + ' selected, ' + (chosen.length - incomplete.length) + ' ready',
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                decisionBar.current?.scrollIntoView({ block: 'start' });
                commitButton.current?.focus({ preventScroll: true });
              }}
            >
              {t('مراجعة الاختيارات', 'Review selections')}
            </button>
          </nav>
          <section id="result" className="notice" role="status" tabIndex="-1">
            {notice}
          </section>
        </div>
        {children}
      </div>
    </div>
  );
}

function InvoicePhoto({ item }) {
  const { catalog, t } = useDesk();
  const [failed, setFailed] = useState(null);
  const product = catalog.get(item.product_id ?? item.name);
  const src = item.image ?? item.product_image ?? product?.image ?? product?.images?.[0];
  return (
    <span className={pos.productPhoto}>
      {src && failed !== src ? (
        <img src={src} alt="" width="52" height="52" onError={() => setFailed(src)} />
      ) : (
        <ImageOff size={20} aria-label={t('الصورة غير متوفرة', 'Image unavailable')} />
      )}
    </span>
  );
}

export function Refund({ order, visit, reasons, busy, onClose, onPay, actualPaid, onActualPaid, changed, setChanged }) {
  const { t, money, english, theme, confirming, confirmDiscard } = useDesk();
  const [reason, setReason] = useState(() =>
    new Set(visit.items.map((i) => i.reason)).size === 1 ? visit.items[0].reason : '',
  );
  const [note, setNote] = useState(() =>
    new Set(visit.items.map((i) => i.note)).size === 1 ? (visit.items[0]?.note ?? '') : '',
  );
  const paid = visit.status === 'confirmed';
  const locked = paid || busy;
  const accepted = visit.items.filter((i) => i.decision.startsWith('accepted'));
  const others = visit.items.length - accepted.length;
  const amount = accepted.reduce((sum, item) => sum + Math.round(item.refundable_amount * 100), 0) / 100;
  // Nothing accepted means nothing to refund: the decisions are recorded with a 0 payout, no typing.
  const noRefund = accepted.length === 0;
  const entered = actualPaid.trim();
  const payoutEdited = order.sale_number ? visit.amountsEdited : Boolean(actualPaid);
  const value = Number(entered);
  const error = !visit.preview_valid
    ? t('تغيّرت حالة القطع. أغلق النافذة وراجع القطع.', 'The items changed. Close this window and review the pieces.')
    : !entered
      ? ''
      : !/^\d+(?:\.\d{1,2})?$/.test(entered) || !Number.isFinite(value)
        ? t('أدخل مبلغًا صحيحًا يساوي صفرًا أو أكثر.', 'Enter a nonnegative amount with up to two decimals.')
        : value > amount
          ? t('يجب ألّا يتجاوز المبلغ قيمة القطع المقبولة.', 'The refund cannot exceed the accepted pieces.')
          : value > (order.sale_number ? Math.max(0, order.treasury_balance) : order.treasury_balance)
            ? t('المبلغ أكبر من رصيد خزينة الفرع الحالي.', 'Payout exceeds the current cash balance.')
            : '';
  const close = async () => {
    // Once paid, only the page refresh is still running: closing must not wait for it.
    if (busy && !paid) return;
    // Reason edits follow the pieces. Only the payout would be lost on return.
    if (!paid && payoutEdited && !await confirmDiscard()) return;
    onClose(changed);
  };
  const footer = (
    <div className="od-portal refund-popup-actions">
      {paid ? (
        <Button onClick={close}>{t('إغلاق', 'Close')}</Button>
      ) : (
        <>
          <Button variant="outline" icon={Undo2} disabled={busy} onClick={close}>
            {t('العودة لتعديل القطع', 'Back to the pieces')}
          </Button>
          <Button
            id="quick-refund"
            icon={Check}
            loading={busy}
            disabled={locked || (!noRefund && !entered) || Boolean(error)}
            onClick={() => onPay(visit, value, changed)}
          >
            {accepted.length ? t('ردّ المبلغ', 'Pay refund') : t('تسجيل القرارات', 'Record decisions')}
          </Button>
        </>
      )}
    </div>
  );
  return (
    <Modal
      isOpen
      suspended={confirming}
      onClose={close}
      title={t('ردّ المبلغ', 'Refund')}
      size="md"
      theme={theme}
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={t('إغلاق', 'Close')}
      closeOnBackdrop={false}
      footer={footer}
    >
      <div
        id="refund-work"
        className="od-portal refund-popup"
        data-edited={!paid && Boolean(payoutEdited || Object.keys(changed).length)}
      >
        <p id="refund-status" className="refund-popup-status" data-state={paid ? 'paid' : 'pending'} role="status">
          {order.sale_number && noRefund
            ? paid
              ? t('تم تسجيل القرارات دون صرف مبلغ.', 'Decisions recorded without payment.')
              : t('راجع القرارات قبل تسجيلها.', 'Review the decisions before recording them.')
            : paid
              ? order.sale_number && !value
                ? t('تم تسجيل الاستلام بلا صرف.', 'Receipt recorded without payment.')
                : t('تم تسليم المبلغ وتسجيل الاستلام في المخزون.', 'Refund paid and inventory updated.')
              : t('الفاتورة بانتظار الصرف. أغلق النافذة لتعديل القطع.', 'Awaiting payout. Close this window to edit the pieces.')}
        </p>
        <div className={pos.sectionHeading}>
          <div>
            <h3 className="refund-popup-title">{t('القطع المقبولة للردّ', 'Accepted pieces')}</h3>
            <p>
              {accepted.length} {t('قطعة', order.sale_number && accepted.length === 1 ? 'piece' : 'pieces')} · <bdi dir="ltr">{order.sale_number ?? order.order_number}</bdi>
            </p>
          </div>
          <strong className={pos.invoiceSubtotal}>
            <bdi dir="ltr">{money(amount)}</bdi>
          </strong>
        </div>
        {accepted.length ? (
          <ul className={pos.cartLines} id="invoice-items" aria-label={t('بنود فاتورة الإرجاع', 'Return invoice lines')}>
            {accepted.map((item) => (
              <li className={pos.cartLine} key={item.id}>
                <div className={pos.cartLineInfo}>
                  <InvoicePhoto item={item.snapshot} />
                  <div className={pos.cartLineDetails}>
                    <strong>
                      <bdi>{item.snapshot.name}</bdi>
                    </strong>
                    <strong className={pos.cartLineTotal}>
                      <bdi dir="ltr">{money(item.refundable_amount)}</bdi>
                    </strong>
                    <p>
                      {t('القطعة ', 'Piece ')}
                      {item.unit_ordinal} ·{' '}
                      {item.decision === 'accepted_damaged' ? t('تالفة', 'Damaged') : t('سليمة', 'Sellable')}
                    </p>
                  </div>
                </div>
                {item.amountControl}
              </li>
            ))}
          </ul>
        ) : (
          <div className={pos.emptyCart}>
            <p>{t('لا قطع مقبولة للردّ', 'No accepted pieces')}</p>
            <span>{t('سجّل القرارات دون صرف مبلغ.', 'Record the decisions without a payout.')}</span>
          </div>
        )}
        {others > 0 && (
          <p className="refund-popup-others">
            {others} {order.sale_number
              ? others === 1
                ? t('قطعة مرفوضة خارج الفاتورة.', 'rejected piece excluded.')
                : t('قطع مرفوضة خارج الفاتورة.', 'rejected pieces excluded.')
              : t('قطع خارج الفاتورة (مرفوضة أو للإحضار لاحقاً).', 'pieces left out (rejected or promised).')}
          </p>
        )}
        {order.sale_number ? (
          !paid && error ? <p className="refund-popup-error" role="status">{error}</p> : null
        ) : <div className="refund-popup-fields">
          <label className={pos.moneyField} htmlFor="manual-amount">
            <span>{t('المبلغ المُعاد للزبون', 'Amount refunded to the customer')}</span>
            <span className={pos.moneyInputWrap}>
              <input
                id="manual-amount"
                type="text"
                name="amount"
                autoComplete="off"
                inputMode="decimal"
                dir="ltr"
                placeholder={t('أدخل المبلغ', 'Enter the amount')}
                aria-describedby="manual-error"
                aria-invalid={!paid && Boolean(error)}
                disabled={locked}
                value={paid ? String(visit.actual_paid ?? 0) : actualPaid}
                // An Arabic keyboard types Arabic-Indic digits and the Arabic decimal sign; keep 0-9 and "." (ADR 0037).
                onChange={(e) => onActualPaid(toLatinNum(e.target.value).replace(/\u066B/g, '.'))}
              />
              <small>$</small>
            </span>
          </label>
          <p className="refund-popup-error" id="manual-error" role="status">
            {!paid && error}
          </p>
          <div className="refund-popup-cause">
            <label htmlFor="refund-reason">{t('سبب الإرجاع', 'Return reason')}</label>
            <select
              id="refund-reason"
              name="reason"
              autoComplete="off"
              disabled={locked}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setChanged({ ...changed, reason: e.target.value });
                if (e.target.value === 'other') document.getElementById('manager-note').focus();
              }}
            >
              {!reason && (
                <option value="" disabled>
                  {t('أسباب مختلفة', 'Multiple reasons')}
                </option>
              )}
              {reasons.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            <label htmlFor="manager-note">
              {reason === 'other'
                ? t('تفاصيل السبب (اختياري)', 'Reason details (optional)')
                : t('ملاحظة المدير (اختيارية)', 'Manager note (optional)')}
            </label>
            <textarea
              id="manager-note"
              name="note"
              dir="auto"
              rows={2}
              maxLength={280}
              autoComplete="off"
              placeholder={t('اكتب توضيحًا مختصرًا', 'Add a short explanation…')}
              disabled={locked}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setChanged({ ...changed, note: e.target.value.trim() || null });
              }}
            />
          </div>
        </div>}
        <section className={pos.summaryRows} id="refund-ledger" aria-label={t('ملخّص الصرف', 'Payout summary')}>
          <div>
            <span>{t('قيمة القطع المقبولة', 'Accepted pieces value')}</span>
            <strong id="refund-total">
              <bdi dir="ltr">{money(amount)}</bdi>
            </strong>
          </div>
          <div>
            <span>{t('رصيد الخزينة الحالي', 'Current cash balance')}</span>
            <strong id="cashbox-balance">
              <bdi dir="ltr">{money(order.treasury_balance)}</bdi>
            </strong>
          </div>
          <div className={pos.summaryTotal}>
            <span>{t('المبلغ المُعاد للزبون', 'Refunded to customer')}</span>
            <div>
              <strong id="refunded-amount">
                <bdi dir="ltr">
                  {paid ? money(visit.actual_paid ?? 0) : entered && !error ? money(value) : '—'}
                </bdi>
              </strong>
            </div>
          </div>
        </section>
      </div>
    </Modal>
  );
}
