// #63 in-store-return and refund-A, 56f677bd. refund-A includes the receipt
// and adds the row hit area, pending lock and check mark to the original draw().
// Owner, #272 round 6: piece choices are toggle buttons, the summary aside is gone,
// «تأكيد القرار» sits under the pieces, and the refund opens as a popup laid out
// like the in-store sale invoice (PosSalesPage).
import { useRef, useState } from 'react';
import { Check, ImageOff, Undo2 } from 'lucide-react';
import { ProductPhoto } from '../../../shared/staff-orders/ProductLine.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { countWords } from '../../../shared/countWords.mjs';
import { isMoneyAmount } from '../../../shared/moneyAmount.mjs';
import { displayCategoryName } from '../../../shared/displayCategoryName.mjs';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import pos from './PosSalesPage.module.css';
import './approved-return.css';
import './receipt.css';
import { toLatinNum } from '../utils/formatters.js';
import { refundPreview } from './returnVisit.js';

function invalidRefund({ value, amount, unit }) {
  return value.choice === 'accept' && !isMoneyAmount(amount, { zero: true, max: unit.share ?? unit.refundable_amount });
}

function PieceAmount({ entry, update }) {
  const { t, money } = useDesk();
  const { key, line, unit, amount } = entry;
  const invalid = invalidRefund(entry);
  const id = 'refund-' + key;
  const label = t('مبلغ الردّ', 'Refund amount');
  return (
    <div className="pos-piece-amount">
      <label htmlFor={id}>{label} · {t('نصيب القطعة', 'Unit share')} <bdi dir="ltr">{money(unit.share ?? unit.refundable_amount)}</bdi></label>
      <input id={id} name={id} type="text" inputMode="decimal" dir="ltr" autoComplete="off"
        aria-label={label + ' ' + line.snapshot.name + t('، القطعة ', ', piece ') + unit.unit_ordinal}
        aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : undefined}
        value={amount}
        onChange={event => update(key, { amount: toLatinNum(event.target.value).replace(/\u066B/g, '.') })} />
      {invalid && <span className="refund-popup-error" role="status" id={id + '-error'}>
        {t('أدخل مبلغاً بين 0 ونصيب القطعة بمنزلتين عشريتين كحد أقصى.', 'Enter 0 through the unit share, with up to two decimals.')}
      </span>}
    </div>
  );
}

function Piece({ entry, index, locked, toggle, update, requestReasons }) {
  const { t, money, english } = useDesk();
  const { line, unit, value, complete, closed, request } = entry;
  const selected = Boolean(value.selected && !locked);
  const product = line.snapshot;
  const disabled = locked || complete || closed;
  const id = 'unit-' + index;
  const title = product.name;
  const details = typeof product.specifications === 'string' ? product.specifications : product.category && displayCategoryName(product.category, english);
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
          {t('الكمية', 'Quantity')} <bdi>{line.quantity}</bdi> · {t('نصيب القطعة', 'Unit share')}{' '}
          <bdi dir="ltr">{money(unit.share ?? unit.refundable_amount)}</bdi>
          {details ? <> · <bdi>{details}</bdi></> : product.code && <> · <bdi dir="ltr">{product.code}</bdi></>}
          {request && (
            <>
              {' · '}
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
          {selected && !complete && value.choice === 'accept' && <PieceAmount entry={entry} update={update} />}
        </div>
        {complete && <p className="status">{t('تم استلامها', 'Received')}</p>}
        {closed && <p className="status">{t('انتهت مهلة إرجاعها', 'Return period ended')}</p>}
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
  search,
  title,
  store,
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
  const decisionBar = useRef(null);
  const commitButton = useRef(null);
  const chosen = units.filter((u) => u.value.selected && !u.complete && !u.closed && !locked);
  const incomplete = chosen.filter(entry => !entry.value.condition || !entry.value.decision || invalidRefund(entry));
  const ready = chosen.length > 0 && !incomplete.length;
  const remaining = units.filter((u) => !u.complete && !u.closed);
  const hint = locked
    ? t('القرار مفتوح في نافذة ردّ المبلغ.', 'The decision is open in the refund window.')
    : !chosen.length
      ? t('اختر قطعة أو أكثر من الإيصال.', 'Choose one or more pieces from the receipt.')
      : ready
        ? t('كل القطع جاهزة. راجع القرارات ثم أكّد.', 'All pieces are ready. Review your decisions and confirm.')
        : t(
            `بقي استكمال ${incomplete.length} من ${countWords('selectedPiece', chosen.length, 'ar', { afterPreposition: true })}.`,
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
          {search}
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
            <div className="decision-bar" ref={decisionBar}>
              <div className="decision-status">
                <p>
                  {t('القطع المختارة: ', '')}
                  <strong id="count">{chosen.length}</strong>
                  {t('، الجاهز: ', ' selected, ')}
                  {chosen.length - incomplete.length}
                  {t('', ' ready')}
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
                `${countWords('selectedPiece', chosen.length)}، الجاهز: ${chosen.length - incomplete.length}`,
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

function refundStatus(t, paid, noRefund, actualPaid) {
  if (noRefund) {
    return paid
      ? t('تم تسجيل القرارات دون صرف مبلغ.', 'Decisions recorded without payment.')
      : t('راجع القرارات قبل تسجيلها.', 'Review the decisions before recording them.');
  }
  if (!paid) return t('الفاتورة بانتظار الصرف. أغلق النافذة لتعديل القطع.', 'Awaiting payout. Close this window to edit the pieces.');
  return Number(actualPaid) === 0
    ? t('تم تسجيل الاستلام بلا صرف.', 'Receipt recorded without payment.')
    : t('تم تسليم المبلغ وتسجيل الاستلام في المخزون.', 'Refund paid and inventory updated.');
}

function excludedPieces(t, items, count) {
  const promised = items.filter(item => item.decision === 'promised').length;
  if (promised > 0 && promised < count) {
    return t(
      `${countWords('piece', count)} خارج الفاتورة، بين مرفوضة وموعودة.`,
      `${countWords('piece', count, 'en')} excluded, rejected or promised.`,
    );
  }
  const kind = promised === 0 ? 'rejectedPiece' : 'promisedPiece';
  return t(`${countWords(kind, count)} خارج الفاتورة.`, `${countWords(kind, count, 'en')} excluded.`);
}

export function Refund({ order, visit, reasons, busy, onClose, onPay, changed, setChanged }) {
  const { t, money, english, theme, confirming } = useDesk();
  const { reason, accepted, merchandiseCents, shipping, payout } = refundPreview(visit, changed);
  const [note, setNote] = useState(() =>
    new Set(visit.items.map((i) => i.note)).size === 1 ? (visit.items[0]?.note ?? '') : '',
  );
  const paid = visit.status === 'confirmed';
  const locked = paid || busy;
  const others = visit.items.length - accepted.length;
  const noRefund = accepted.length === 0;
  const error = !visit.preview_valid
    ? t('تغيّرت حالة القطع. أغلق النافذة وراجع القطع.', 'The items changed. Close this window and review the pieces.')
    : payout > Math.max(0, order.treasury_balance)
      ? t('المبلغ أكبر من رصيد خزينة الفرع الحالي.', 'Payout exceeds the current cash balance.')
      : '';
  const close = () => {
    if (!busy || paid) onClose(changed);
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
            disabled={locked || Boolean(error)}
            onClick={() => onPay(visit, payout, changed)}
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
        data-edited={!paid && Object.keys(changed).length > 0}
      >
        <p id="refund-status" className="refund-popup-status" data-state={paid ? 'paid' : 'pending'} role="status">
          {refundStatus(t, paid, noRefund, visit.actual_paid)}
        </p>
        <section className="refund-popup-pieces" aria-labelledby="refund-pieces-title">
          <div className={`${pos.sectionHeading} refund-popup-heading`}>
            <h3 className="refund-popup-title" id="refund-pieces-title">{t('القطع المقبولة للردّ', 'Accepted pieces')}</h3>
            <p>
              <bdi>{countWords('piece', accepted.length, english ? 'en' : 'ar')}</bdi> · <bdi dir="ltr">{order.sale_number ?? order.order_number}</bdi>
            </p>
          </div>
          {accepted.length ? (
            <ul className={pos.cartLines} id="invoice-items" aria-label={t('بنود فاتورة الإرجاع', 'Return invoice lines')}>
              {accepted.map((item) => (
                <li className={pos.cartLine} key={item.id}>
                  <div className={pos.cartLineInfo}>
                    <InvoicePhoto item={item.snapshot} />
                    <div className={`${pos.cartLineDetails} refund-popup-piece`}>
                      <strong>
                        <bdi>{item.snapshot.name}</bdi>
                      </strong>
                      <strong className={`${pos.cartLineTotal} refund-popup-amount`}>
                        <bdi dir="ltr">{money(item.refund_amount ?? item.refundable_amount)}</bdi>
                      </strong>
                      <p>
                        {t('القطعة ', 'Piece ')}
                        <bdi>{item.unit_ordinal}</bdi> ·{' '}
                        {item.decision === 'accepted_damaged' ? t('تالفة', 'Damaged') : t('سليمة', 'Sellable')}
                      </p>
                    </div>
                  </div>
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
              {excludedPieces(t, visit.items, others)}
            </p>
          )}
        </section>
        {reasons && (
          <div className="refund-popup-cause">
            <label htmlFor="refund-reason">{t('سبب الإرجاع', 'Return reason')}</label>
            <select
              id="refund-reason"
              name="reason"
              autoComplete="off"
              disabled={locked}
              value={reason}
              onChange={(e) => {
                setChanged({ ...changed, reason: e.target.value });
                if (e.target.value === 'other') document.getElementById('manager-note')?.focus();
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
              rows={1}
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
        )}
        <section className={`${pos.summaryRows} refund-popup-summary`} id="refund-ledger" aria-label={t('ملخّص الصرف', 'Payout summary')}>
          <div>
            <span>{t('قيمة القطع المقبولة', 'Accepted pieces value')}</span>
            <strong id="refund-total">
              <bdi dir="ltr">{money(merchandiseCents / 100)}</bdi>
            </strong>
          </div>
          {shipping > 0 && (
            <>
              <div>
                <span>{t('ردّ تكلفة الشحن', 'Shipping refund')}</span>
                <strong><bdi dir="ltr">{money(shipping)}</bdi></strong>
              </div>
              <div>
                <span>{t('إجمالي الفاتورة', 'Invoice total')}</span>
                <strong><bdi dir="ltr">{money(payout)}</bdi></strong>
              </div>
            </>
          )}
          <div>
            <span>{t('رصيد الخزينة الحالي', 'Current cash balance')}</span>
            <strong id="cashbox-balance">
              <bdi dir="ltr">{money(order.treasury_balance)}</bdi>
            </strong>
          </div>
          <div className={`${pos.summaryTotal} refund-popup-total`}>
            <span>{t('المبلغ المُعاد للزبون', 'Refunded to customer')}</span>
            <strong id="refunded-amount" aria-live="polite">
              <bdi dir="ltr">{money(payout)}</bdi>
            </strong>
          </div>
        </section>
        {!paid && error && <p className="refund-popup-error" role="status">{error}</p>}
      </div>
    </Modal>
  );
}
