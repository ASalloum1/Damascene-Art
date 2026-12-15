// Port of #63 online-order-B, with each route marker driven by current API custody.
import { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Truck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label, locationLabel } from './labels.js';
import { Delivery, RefusalCount } from './Refusals.jsx';
import './journey.css';
import ProductLine from './ProductLine.jsx';

export function PieceRoute({ piece }) {
  const { t } = useDesk();
  if (!['reserved', 'in_transit', 'received', 'shortage'].includes(piece.status)) return null;
  const stops = ['reserved', 'in_transit', 'received'];
  const current = piece.status === 'shortage' ? 'reserved' : piece.status;
  const currentIndex = stops.indexOf(current);
  const progress = piece.status === 'received' ? 1 : piece.status === 'in_transit' ? 0.5 : 0;

  return (
    <article
      className="op-polished op-route-inline"
      aria-label={t('مسار ', 'Journey for ') + (piece.product_name ?? '')}
      data-custody={piece.status}
    >
      <div className="op-track" style={{ '--route-progress': progress }}>
        {stops.map((step, n) => {
          const complete = currentIndex > n;
          return (
            <div
              key={step}
              aria-current={current === step ? 'step' : undefined}
              className={currentIndex >= n ? 'op-complete' : ''}
            >
              <div className="op-marker-slot">
                {current === step ? (
                  <span
                    className="op-location-marker"
                    data-flip-id={`journey-${piece.id}`}
                    aria-label={`${t('الموقع الحالي', 'Current location')} ${label(t, piece.status)}`}
                  >
                    <Package size={14} aria-hidden="true" />
                    <span>{t('هنا الآن', 'Here now')}</span>
                  </span>
                ) : (
                  <span className={`op-stop-icon${complete ? ' op-stop-done' : ''}`}>
                    {complete ? (
                      <CheckCircle2 size={15} aria-hidden="true" />
                    ) : n === 1 ? (
                      <Truck size={15} aria-hidden="true" />
                    ) : (
                      <Package size={15} aria-hidden="true" />
                    )}
                  </span>
                )}
              </div>
              <div className="op-stop-label">
                <strong>
                  <bdi>
                    {n === 0
                      ? locationLabel(t, piece.source?.name ?? piece.source_name)
                      : n === 1
                        ? t('النقل', 'Transport')
                        : t('الأونلاين', 'Online store')}
                  </bdi>
                </strong>
                <span>{label(t, step)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

export function PieceActions({ piece, order, run, pending }) {
  const { t, Button } = useDesk();
  const [shortage, setShortage] = useState(false);
  const [source, setSource] = useState('');
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');

  const { id, status, messages = [] } = piece;
  const online = Boolean(order);

  async function send(event) {
    event.preventDefault();
    if (draft.trim() && (await run('sendFulfillmentMessage', ...(online ? [order.id] : []), id, draft.trim())))
      setDraft('');
  }

  return (
    <div className="piece-operations">
      {online && (
        <div className="od-line piece-source-row">
          <span>
            <bdi>{locationLabel(t, piece.source?.name)}</bdi> · {piece.quantity}
          </span>
          <span className="od-status" data-status={status}>
            {label(t, status)}
          </span>
        </div>
      )}
      <PieceRoute piece={piece} />
      {piece.shortage_note && (
        <p className="piece-note-text" dir="auto">
          {piece.shortage_note}
        </p>
      )}
      {piece.replacement && (
        <p className="piece-note-text">
          {t('المصدر البديل', 'Replacement')} · <bdi>{piece.replacement.source_name}</bdi>
        </p>
      )}
      {piece.replacement_for && (
        <p className="piece-note-text">
          {t('بدلاً من', 'Replaces')} <bdi>{piece.replacement_for.source_name}</bdi>
        </p>
      )}
      {status === 'in_transit' && (
        <p className="piece-hint">
          {piece.order_cancelled
            ? t(
                'أُلغي الطلب. تعود القطع لرصيد الأونلاين عند استلامها.',
                'Cancelled. Stock returns online upon receipt.',
              )
            : online
              ? t('عند وصول القطع، عدّها ثم أكّد الاستلام.', 'Count the pieces before confirming receipt.')
              : t('بانتظار تأكيد استلام الأونلاين', 'Awaiting receipt at the online store')}
        </p>
      )}
      {online && status === 'shortage' && order.can_cancel && !piece.alternatives.length && (
        <p className="piece-hint">{t('لا يوجد مصدر يملك الكمية المطلوبة.', 'No source has enough stock.')}</p>
      )}
      <footer className="piece-actions">
        <details className="op-messages">
          <summary>
            <MessageSquare size={14} aria-hidden="true" />
            <span>
              {t('رسائل التجهيز', 'Messages')} ({messages.length})
            </span>
          </summary>
          <div className="op-messages-body">
            {messages.length > 0 ? (
              messages.map((message) => (
                <div key={message.id} className="op-message-item">
                  <strong>
                    <bdi>{message.sender}</bdi>
                  </strong>
                  <p dir="auto">{message.body}</p>
                </div>
              ))
            ) : (
              <p className="od-muted">{t('لا توجد رسائل بعد.', 'No messages yet.')}</p>
            )}
            <form className="od-actions" onSubmit={send}>
              <input
                autoComplete="off"
                name="message"
                aria-label={t('نص الرسالة', 'Message')}
                placeholder={t('اكتب رسالة…', 'Write a message…')}
                dir="auto"
                maxLength={2000}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <Button size="sm" type="submit" disabled={!draft.trim() || pending}>
                {t('إرسال', 'Send')}
              </Button>
            </form>
          </div>
        </details>

        {status === 'in_transit' && online && (
          <div className="od-actions piece-cta">
            <Button size="sm" disabled={pending} onClick={() => run('receiveOrderAllocation', order.id, id)}>
              {t('تأكيد الاستلام بعد العدّ', 'Confirm counted receipt')}
            </Button>
          </div>
        )}

        {!online && status === 'reserved' && !piece.order_cancelled && (
          <div className="od-actions piece-cta">
            <Button size="sm" disabled={pending} onClick={() => run('handoffFulfillmentTask', id)}>
              {t('تأكيد التسليم للنقل', 'Confirm handoff')}
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setShortage(!shortage)}>
              {t('تبليغ نقص', 'Report shortage')}
            </Button>
          </div>
        )}

        {online && status === 'shortage' && order.can_cancel && piece.alternatives.length > 0 && (
          <div className="od-actions piece-cta">
            <select
              name="source"
              autoComplete="off"
              aria-label={t('مصدر بديل', 'Replacement source')}
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              <option value="">{t('اختر مصدراً بديلاً', 'Select replacement source')}</option>
              {piece.alternatives.map((option) => (
                <option key={option.store_id} value={option.store_id}>
                  {option.name} · {option.available_quantity}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={pending || !source}
              onClick={() => run('replaceOrderAllocation', order.id, id, Number(source))}
            >
              {t('اعتماد البديل', 'Confirm replacement')}
            </Button>
          </div>
        )}
      </footer>

      {!online && status === 'reserved' && !piece.order_cancelled && shortage && (
        <form
          className="od-stack piece-shortage-form"
          onSubmit={(event) => {
            event.preventDefault();
            run('reportFulfillmentShortage', id, note.trim());
          }}
        >
          <label className="od-field">
            {t('ملاحظة النقص (اختيارية)', 'Shortage note (optional)')}
            <textarea
              autoComplete="off"
              name="shortage"
              dir="auto"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="od-actions piece-cta">
            <Button size="sm" variant="outline" type="button" onClick={() => setShortage(false)}>
              {t('تراجع', 'Cancel')}
            </Button>
            <Button size="sm" type="submit" disabled={pending}>
              {t('إرسال البلاغ', 'Send report')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function Customer({ order, open }) {
  const { t } = useDesk();
  const { name, email, phone } = contact(order);
  const delivery = order.shipping;
  const phoneValue = delivery?.recipient_phone || phone;
  const address = [delivery?.street, delivery?.city, delivery?.country].filter(Boolean).join(t('، ', ', '));
  const distinctRecipient = delivery?.recipient_name && delivery.recipient_name !== name;

  return (
    <section className="slip-contact" aria-label={t('بيانات الزبون والتوصيل', 'Customer and delivery')}>
      <div className="slip-contact-col">
        <div className="slip-contact-head">
          <h3>
            <UserRound aria-hidden="true" size={14} />
            {t('الزبون', 'Customer')}
          </h3>
          <RefusalCount email={email} />
        </div>
        <button type="button" className="slip-customer-btn" onClick={open}>
          <bdi>{name}</bdi>
          <ChevronLeft aria-hidden="true" size={14} />
        </button>
        <ul className="slip-contact-meta">
          {email ? (
            <li>
              <Mail aria-hidden="true" size={13} />
              <bdi dir="ltr">{email}</bdi>
            </li>
          ) : null}
          {phoneValue ? (
            <li>
              <Phone aria-hidden="true" size={13} />
              <bdi dir="ltr">{phoneValue}</bdi>
            </li>
          ) : null}
        </ul>
      </div>
      <div className="slip-contact-col">
        <div className="slip-contact-head">
          <h3>
            <MapPin aria-hidden="true" size={14} />
            {t('التوصيل', 'Delivery')}
          </h3>
        </div>
        {distinctRecipient ? (
          <strong className="slip-recipient">
            <bdi>{delivery.recipient_name}</bdi>
          </strong>
        ) : null}
        <p className="slip-address">
          <bdi>{address || '—'}</bdi>
        </p>
      </div>
    </section>
  );
}

export default function OrderDetails({ row, role, run, pending, openCustomer }) {
  const { t, Button, money, date, variant } = useDesk();
  const task = role === 'task',
    online = role === 'online';
  const items = task ? [row] : row.items;
  const pieces = task
    ? [row]
    : items.flatMap((item) =>
        (item.allocations ?? []).map((allocation) => ({
          ...allocation,
          product_id: item.product_id,
          unit_price: item.unit_price,
          product_name: item.product_name,
          lineId: item.id,
        })),
      );
  const active = pieces.filter((piece) => piece.status !== 'replaced');
  const received = active.filter((piece) => piece.status === 'received').length;
  const splitLayout = !task && (variant === 'G' || variant === 'H');

  const paymentBlock = !task ? (
    <div className="slip-payment">
      {row.discount > 0 && (
        <div className="od-line">
          <span>{t('الخصم', 'Discount')}</span>
          <bdi dir="ltr">−{money(row.discount)}</bdi>
        </div>
      )}
      {row.wrapping_fee > 0 && (
        <div className="od-line">
          <span>{t('التغليف', 'Wrapping')}</span>
          <bdi dir="ltr">{money(row.wrapping_fee)}</bdi>
        </div>
      )}
      <div className="od-line">
        <span className="od-actions">
          <Wallet size={15} aria-hidden="true" />
          {label(t, row.payment_method)}
        </span>
        <strong>
          {t('الإجمالي', 'Total')} <bdi dir="ltr">{money(row.total)}</bdi>
        </strong>
      </div>
    </div>
  ) : null;

  const shippingBlock =
    online && row.can_cancel ? (
      <section className="od-stack op-shipping">
        <div className="od-line">
          <strong>
            {row.can_ship
              ? t('الطلب جاهز للشحن', 'Ready for shipment')
              : t('بانتظار اكتمال التجميع', 'Waiting for assembly')}
          </strong>
          <Button size="sm" icon={Truck} disabled={!row.can_ship || pending} onClick={() => run('shipOrder', row.id)}>
            {t('تأكيد تسليم الطرد لشركة الشحن', 'Confirm handoff to carrier')}
          </Button>
        </div>
        <details>
          <summary>{t('إلغاء الطلب قبل الشحن', 'Cancel before shipping')}</summary>
          {active.map((item) => (
            <ProductLine key={item.id} item={item}>
              <small>
                {item.status === 'received'
                  ? t('تعود إلى رصيد الأونلاين', 'Return to online stock')
                  : item.status === 'in_transit'
                    ? t('تبقى بالطريق حتى الاستلام', 'Remain in transit until received')
                    : item.status === 'shortage'
                      ? t('تبقى خارج المتاح حتى التحقق', 'Unavailable until verified')
                      : t('تعود إلى المصدر', 'Release at source')}
              </small>
            </ProductLine>
          ))}
          <Button size="sm" variant="danger" disabled={pending} onClick={() => run('cancelOrder', row.id)}>
            {t('تأكيد الإلغاء', 'Confirm cancellation')}
          </Button>
        </details>
      </section>
    ) : null;

  return (
    <article className="op-main" data-split={splitLayout}>
      <header className="slip-heading od-line">
        <div>
          <h2>
            <bdi dir="ltr">{row.order_number}</bdi>
          </h2>
          {!task && (
            <small>
              <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
            </small>
          )}
        </div>
        <span className="od-status" data-status={row.status}>
          {label(t, row.status)}
        </span>
      </header>
      <div className="slip-body">
        <div className="slip-lines">
          <div className="od-line slip-section-head">
            <h3>{task ? t('القطع المطلوبة', 'Items to prepare') : t('ملخّص الطلب', 'Order summary')}</h3>
            {online && row.can_cancel && active.length > 0 && (
              <small role="status" className="slip-assembly-tally">
                {t('المستلم بعد العدّ', 'Counted')}{' '}
                <bdi dir="ltr">
                  {received} / {active.length}
                </bdi>
              </small>
            )}
          </div>
          {items.map((item, index) => (
            <section className="slip-item" key={item.id ?? index}>
              <ProductLine item={item}>
                {item.store ? (
                  <small>
                    {item.quantity} ×{' '}
                    <bdi dir="ltr">
                      {money((item.line_total ?? item.price ?? 0) / Math.max(1, item.quantity ?? 1))}
                    </bdi>{' '}
                    · <bdi>{locationLabel(t, item.store)}</bdi>
                  </small>
                ) : undefined}
              </ProductLine>
              {pieces
                .filter((piece) => task || piece.lineId === item.id)
                .map((piece) => (
                  <PieceActions
                    key={piece.id}
                    piece={piece}
                    order={online ? row : null}
                    run={run}
                    pending={pending}
                  />
                ))}
            </section>
          ))}
          {!splitLayout && paymentBlock}
        </div>
        {splitLayout ? (
          <aside className="slip-aside">
            {paymentBlock}
            <Customer order={row} open={openCustomer} />
            {online && row.shipped_at && <Delivery order={row} />}
            {shippingBlock}
          </aside>
        ) : (
          !task && <Customer order={row} open={openCustomer} />
        )}
      </div>
      {!splitLayout && online && row.shipped_at && <Delivery order={row} />}
      {!splitLayout && shippingBlock}
    </article>
  );
}
