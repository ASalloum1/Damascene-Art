// #63 in-store-return and refund-A, 56f677bd. refund-A includes the receipt
// and adds the row hit area, pending lock and check mark to the original draw().
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { ProductPhoto } from '../../../shared/staff-orders/ProductLine.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import './approved-return.css';
import './receipt.css';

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
      ],
    ],
    [
      'choice',
      t('قرارك', 'Your decision'),
      [
        ['accept', t('قبول الإرجاع', 'Accept return')],
        ['reject', t('رفض الإرجاع', 'Reject return')],
        ...(!unit.open_promise_item_id ? [['promise', t('إحضار لاحقاً', 'Bring later')]] : []),
      ],
    ],
  ];
  function choose(key, option) {
    const next = { ...value, [key]: option };
    const decision =
      next.choice === 'promise'
        ? 'promised'
        : next.choice === 'reject'
          ? 'rejected'
          : next.choice === 'accept' && next.condition
            ? next.condition === 'good'
              ? 'accepted_sellable'
              : 'accepted_damaged'
            : '';
    update(entry.key, { [key]: option, decision });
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
            <fieldset key={key}>
              <legend>{text}</legend>
              {choices.map(([option, name]) => (
                <label key={option}>
                  <input
                    type="radio"
                    name={key + '-' + index}
                    value={option}
                    checked={value[key] === option}
                    aria-label={name + ' ' + title + ordinal}
                    onChange={() => choose(key, option)}
                  />
                  {name}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        {complete && <p className="status">{t('تم استلامها', 'Received')}</p>}
      </div>
    </article>
  );
}

export default function ReturnReceipt({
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
  const chosen = units.filter((u) => u.value.selected && !u.complete && !locked);
  const incomplete = chosen.filter(
    ({ value }) => !value.decision || (!value.condition && value.decision !== 'promised'),
  );
  const ready = chosen.length > 0 && !incomplete.length;
  const remaining = units.filter((u) => !u.complete);
  const hint = !order
    ? t('افتح الطلب لتظهر القطع.', 'Open an order to see its pieces.')
    : locked
      ? t(
          'الفاتورة معلّقة. عدّل القطع أو سلّم المبلغ لتسجيل الاستلام.',
          'Invoice pending. Edit the pieces or pay the refund to record receipt.',
        )
      : !chosen.length
        ? t('اختر قطعة أو أكثر من الإيصال.', 'Choose one or more pieces from the receipt.')
        : ready
          ? t('كل القطع جاهزة. راجع القرارات ثم أكّد.', 'All pieces are ready. Review your decisions and confirm.')
          : t(
              'بقي استكمال ' + incomplete.length + ' من ' + chosen.length + ' قطع مختارة.',
              incomplete.length + ' of ' + chosen.length + ' pieces need a decision.',
            );
  function review(u) {
    const row = document.getElementById('piece-' + units.indexOf(u));
    row.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    row
      .querySelector(u.value.condition ? 'input[name^=choice]' : 'input[name^=condition]')
      ?.focus({ preventScroll: true });
  }
  return (
    <div className="receipt63" data-dark={dark} data-edited={chosen.length > 0}>
      <div className="shell">
        <div className="heading">
          <div>
            <h1>{t('استلام الإرجاع', 'Receive return')}</h1>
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
          <div>
            <section className="search">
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
              <button className="text-button" id="missing" onClick={() => setMissing(!missing)}>
                {t('الزبون بلا رقم طلب', 'Customer has no order number')}
              </button>
              <p id="lookup-status" role={error ? 'alert' : 'status'}>
                {error ||
                  (missing &&
                    t(
                      'اطلب من الزبون فتح الطلب من حسابه أو إحضار الإيصال.',
                      'Ask the customer to open their order or bring the receipt.',
                    ))}
              </p>
            </section>
            <section id="order" hidden={!order}>
              <div className="order-title">
                <h2>
                  {t('قطع الطلب', 'Order items')} <bdi dir="ltr">{order?.order_number}</bdi>
                </h2>
                <button id="all" disabled={!remaining.length || locked || busy} onClick={toggleAll}>
                  {chosen.length && chosen.length === remaining.length
                    ? t('إلغاء تحديد الكل', 'Clear selection')
                    : t('تحديد الكل', 'Select all')}
                </button>
              </div>
              {order?.return_request && (
                <p className="muted">
                  {t('طلب إرجاع مرتبط', 'Linked return request')}{' '}
                  <bdi dir="ltr">{order.return_request.reference_code}</bdi>
                </p>
              )}
              <div id="pieces">
                {units.map((entry, index) => (
                  <Piece key={entry.key} {...{ entry, index, locked, toggle, update, requestReasons }} />
                ))}
              </div>
              <p className="muted piece-note">
                {t(
                  'قارن الصور بقطع الزبون. عند قبول قطعة تالفة، تُعزل عن البيع.',
                  'Compare the photos with the pieces. Accepted damaged items stay out of saleable stock.',
                )}
              </p>
            </section>
            <section id="result" className="notice" role="status" tabIndex="-1">
              {notice}
            </section>
          </div>
          <aside>
            <h2>{t('ملخّص الاستلام', 'Receipt summary')}</h2>
            <div className="total">
              <span>{t('القطع المحددة', 'Selected pieces')}</span>
              <strong id="count">{chosen.length}</strong>
            </div>
            <progress
              id="review-progress"
              aria-label={t('اكتمال قرارات القطع', 'Inspection progress')}
              max={Math.max(1, chosen.length)}
              value={chosen.length - incomplete.length}
              hidden={!chosen.length}
            />
            <p id="hint">{hint}</p>
            <ul id="summary">
              {chosen.map((u) => (
                <li key={u.key}>
                  <strong>
                    <bdi>{u.line.snapshot.name}</bdi>{' '}
                    {u.line.quantity > 1 && t('، القطعة ', ', piece ') + u.unit.unit_ordinal}
                  </strong>
                  <p>
                    {u.value.condition
                      ? u.value.condition === 'good'
                        ? t('سليمة', 'Sellable')
                        : t('تالفة', 'Damaged')
                      : t('اختر الحالة', 'Choose condition')}{' '}
                    ·{' '}
                    {u.value.choice
                      ? {
                          accept: t('قبول', 'Accept'),
                          reject: t('رفض', 'Reject'),
                          promise: t('إحضار لاحقاً', 'Promised'),
                        }[u.value.choice]
                      : t('اختر القرار', 'Choose decision')}
                  </p>
                  <button className="review-piece" onClick={() => review(u)}>
                    {incomplete.includes(u)
                      ? t('استكمال القطعة', 'Finish piece')
                      : t('مراجعة القطعة', 'Review piece')}
                  </button>
                </li>
              ))}
            </ul>
            <button id="commit" disabled={busy || locked || !ready} onClick={commit}>
              {t('تأكيد قرارات الإرجاع', 'Confirm return decisions')}
            </button>
            <p className="muted">
              {t('الأرصدة تتحدّث عند تأكيد الصرف.', 'Balances update when payout is confirmed.')}
            </p>
          </aside>
        </div>
        {children}
      </div>
      <nav
        className="mobile-review"
        hidden={!chosen.length}
        aria-label={t('مراجعة الاختيارات', 'Review selections')}
      >
        <span>
          {chosen.length} {t('قطع مختارة،', 'selected,')} {chosen.length - incomplete.length} {t('جاهزة', 'ready')}
        </span>
        <button
          onClick={() => {
            document.querySelector('.receipt63 aside').scrollIntoView({ block: 'start' });
            document.getElementById('commit').focus({ preventScroll: true });
          }}
        >
          {t('مراجعة الاختيارات', 'Review selections')}
        </button>
      </nav>
    </div>
  );
}

export function Refund({ order, visit, reasons, busy, onEdit, onPay, actualPaid, onActualPaid }) {
  const { t, money } = useDesk();
  const root = useRef(null);
  const [reason, setReason] = useState(() =>
    new Set(visit.items.map((i) => i.reason)).size === 1 ? visit.items[0].reason : '',
  );
  const [note, setNote] = useState(() =>
    new Set(visit.items.map((i) => i.note)).size === 1 ? (visit.items[0]?.note ?? '') : '',
  );
  const [changed, setChanged] = useState({});
  const paid = visit.status === 'confirmed';
  const locked = paid || busy;
  const accepted = visit.items.filter((i) => i.decision.startsWith('accepted'));
  const amount = accepted.reduce((sum, item) => sum + Math.round(item.refundable_amount * 100), 0) / 100;
  const total =
    order.items.flatMap((line) => line.units).reduce((sum, u) => sum + Math.round(u.refundable_amount * 100), 0) /
    100;
  const remaining =
    order.items.flatMap((line) => line.units).filter((u) => u.available_for_return || u.open_promise_item_id)
      .length - (paid ? 0 : accepted.length);
  const value = actualPaid.trim() === '' ? amount : Number(actualPaid);
  const error = !visit.preview_valid
    ? t('تغيّرت حالة القطع. عدّل القطع أولاً.', 'The items changed. Edit the pieces first.')
    : !Number.isFinite(value) || value < 0 || (actualPaid.trim() && !/^\d+(?:\.\d{1,2})?$/.test(actualPaid.trim()))
      ? t('أدخل مبلغًا صحيحًا يساوي صفرًا أو أكثر.', 'Enter a nonnegative amount with up to two decimals.')
      : value > amount
        ? t('يجب ألّا يتجاوز المبلغ قيمة الفاتورة.', 'Payout cannot exceed the invoice.')
        : value > order.treasury_balance
          ? t('المبلغ أكبر من رصيد خزينة الفرع الحالي.', 'Payout exceeds the current cash balance.')
          : '';
  useEffect(() => {
    root.current.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [visit.id, paid]);
  return (
    <section
      ref={root}
      id="refund-work"
      data-edited={!paid && Boolean(actualPaid || Object.keys(changed).length)}
      className="refund-work"
      aria-live="polite"
    >
      <div className="refund-heading">
        <h2>{t('ردّ المبلغ', 'Refund')}</h2>
        <p id="refund-status" className="refund-status" data-state={paid ? 'paid' : 'pending'} role="status">
          {paid
            ? t('تم تسليم المبلغ وتسجيل الاستلام.', 'Refund paid and receipt recorded.')
            : t('الفاتورة بانتظار الصرف', 'Invoice awaiting payout')}
        </p>
      </div>
      <div id="refund-layout" className="refund-layout-view refund-layout-view-a">
        <div className="refund-layout refund-layout-a">
          <div className="refund-details">
            <div className="refund-block">
              <h3>{t('تفاصيل الفاتورة', 'Invoice details')}</h3>
              <table
                className="invoice-lines"
                id="invoice-items"
                aria-label={t('بنود فاتورة الإرجاع', 'Return invoice lines')}
              >
                <thead>
                  <tr>
                    <th scope="col">{t('القطعة', 'Piece')}</th>
                    <th scope="col">{t('سعر القطعة', 'Price')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visit.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <ProductPhoto item={item.snapshot} />
                        <bdi>{item.snapshot.name}</bdi> {t('، القطعة ', ' · Piece ')}
                        {item.unit_ordinal}
                        {!item.decision.startsWith('accepted') && (
                          <small className="refund-entry-detail">
                            {item.decision === 'promised' ? t('إحضار لاحقاً', 'Promised') : t('مرفوضة', 'Rejected')}
                          </small>
                        )}
                      </td>
                      <td>
                        <bdi dir="ltr">
                          {money(item.decision.startsWith('accepted') ? item.refundable_amount : 0)}
                        </bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">{t('إجمالي القطع المقبولة', 'Accepted items total')}</th>
                    <td>
                      <bdi dir="ltr">{money(amount)}</bdi>
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('إجمالي الفاتورة الأصلية', 'Original invoice total')}</th>
                    <td>
                      <bdi dir="ltr">{money(total)}</bdi>
                    </td>
                  </tr>
                </tfoot>
              </table>
              <p className="refund-note">
                {remaining <= 0
                  ? t('اكتمل إرجاع كل الوحدات.', 'All pieces returned.')
                  : t(
                      'بقي ' +
                        remaining +
                        ' من ' +
                        order.items.reduce((n, i) => n + i.quantity, 0) +
                        ' وحدات الطلب.',
                      remaining + ' pieces remaining.',
                    )}
              </p>
            </div>
            <div className="refund-cause">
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
              <div className="refund-note-field">
                <label htmlFor="manager-note">
                  {reason === 'other'
                    ? t('تفاصيل السبب (اختياري)', 'Reason details (optional)')
                    : t('ملاحظة المدير (اختيارية)', 'Manager note (optional)')}
                </label>
                <textarea
                  id="manager-note"
                  name="note"
                  dir="auto"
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
            </div>
          </div>
          <div className="refund-actions">
            <div className="refund-block">
              <h3>{t('المبلغ المحسوب من الفاتورة', 'Calculated refund')}</h3>
              <div className="refund-total" id="refund-total">
                <bdi dir="ltr">{money(amount)}</bdi>
              </div>
              <label htmlFor="manual-amount">{t('مبلغ يدوي (اختياري)', 'Manual amount (optional)')}</label>
              <div className="refund-manual">
                <input
                  id="manual-amount"
                  type="text"
                  name="amount"
                  autoComplete="off"
                  inputMode="decimal"
                  dir="ltr"
                  placeholder={t('مثال: 0 أو 100', 'Example: 0 or 100')}
                  aria-describedby="manual-error"
                  aria-invalid={!paid && Boolean(error)}
                  disabled={locked}
                  value={paid ? String(visit.actual_paid ?? 0) : actualPaid}
                  onChange={(e) => onActualPaid(e.target.value)}
                />
              </div>
              <p className="refund-error" id="manual-error" role="status">
                {!paid && error}
              </p>
              <button
                type="button"
                className="refund-action"
                id="quick-refund"
                disabled={locked || Boolean(error)}
                onClick={() => onPay(visit, value, changed)}
              >
                {accepted.length ? t('ردّ المبلغ', 'Pay refund') : t('تسجيل القرارات', 'Record decisions')}
              </button>
              {paid ? (
                <p className="refund-paid">
                  {t('سُلّم المبلغ، وسُجّل الاستلام في المخزون.', 'Refund paid and inventory updated.')}
                </p>
              ) : (
                <div className="refund-edit-section">
                  <button
                    type="button"
                    className="refund-edit"
                    id="edit-return-items"
                    disabled={busy}
                    onClick={() => onEdit(changed)}
                  >
                    {t('تعديل القطع', 'Edit pieces')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <div id="refund-ledger" className="refund-ledger">
        <dl className="refund-balances">
          <div>
            <dt>{t('المبلغ المُعاد للزبون', 'Refunded to customer')}</dt>
            <dd id="refunded-amount">
              <bdi dir="ltr">{money(visit.actual_paid ?? 0)}</bdi>
            </dd>
          </div>
          <div>
            <dt>{t('رصيد الخزينة الحالي', 'Current cash balance')}</dt>
            <dd id="cashbox-balance">
              <bdi dir="ltr">{money(order.treasury_balance)}</bdi>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
