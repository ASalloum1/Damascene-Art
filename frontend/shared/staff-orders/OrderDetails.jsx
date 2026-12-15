// Port of #63 online-order-B, with each route marker driven by current API custody.
import { useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  MessageSquare,
  Package,
  Truck,
  Route,
  UserRound,
  Wallet,
  ChevronLeft,
} from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label, locationLabel } from './labels.js';
import { Delivery, RefusalCount } from './Refusals.jsx';
import './journey.css';

import ProductLine from './ProductLine.jsx';
import { Dialog } from './Desk.jsx';

function Journey({ pieces, close }) {
  const { t } = useDesk();
  return (
    <Dialog title={t('من المصدر إلى التجميع', 'From source to assembly')} close={close}>
      <div className="op-polished">
        <section className="op-journey">
          {pieces.map((i) => (
            <article key={i.id} aria-label={t('مسار ', 'Journey for ') + i.product_name} data-custody={i.status}>
              <header className="op-piece-heading">
                <ProductLine item={i} />
                <span className="op-custody-tag">
                  {i.status === 'received' ? (
                    <CheckCircle2 size={16} />
                  ) : i.status === 'in_transit' ? (
                    <Truck size={16} />
                  ) : (
                    <MapPin size={16} />
                  )}{' '}
                  {label(t, i.status)}
                </span>
              </header>
              {['reserved', 'in_transit', 'received', 'shortage'].includes(i.status) && (
                <div
                  className="op-track"
                  style={{ '--route-progress': i.status === 'received' ? 1 : i.status === 'in_transit' ? 0.5 : 0 }}
                >
                  {['reserved', 'in_transit', 'received'].map((s, n) => {
                    const current = i.status === 'shortage' ? 'reserved' : i.status;
                    const complete = ['reserved', 'in_transit', 'received'].indexOf(current) > n;
                    return (
                      <div
                        key={s}
                        aria-current={current === s ? 'step' : undefined}
                        className={
                          ['reserved', 'in_transit', 'received'].indexOf(current) >= n ? 'op-complete' : ''
                        }
                      >
                        <div className="op-marker-slot">
                          {current === s ? (
                            <span
                              className="op-location-marker"
                              data-flip-id={`journey-${i.id}`}
                              aria-label={`${t('الموقع الحالي', 'Current location')} ${label(t, i.status)}`}
                            >
                              <Package size={18} />
                              <span>{t('هنا الآن', 'Here now')}</span>
                            </span>
                          ) : (
                            <span className={`op-stop-icon${complete ? ' op-stop-done' : ''}`}>
                              {complete ? (
                                <CheckCircle2 size={21} />
                              ) : n === 1 ? (
                                <Truck size={21} />
                              ) : (
                                <Package size={21} />
                              )}
                            </span>
                          )}
                        </div>
                        <div className="op-stop-label">
                          <strong>
                            {n === 0
                              ? locationLabel(t, i.source?.name ?? i.source_name)
                              : n === 1
                                ? t('النقل', 'Transport')
                                : t('الأونلاين', 'Online store')}
                          </strong>
                          <span>{label(t, s)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </section>
      </div>
    </Dialog>
  );
}

function PieceActions({ piece, order, run, pending }) {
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
        <div className="od-line">
          <span>
            <bdi>{locationLabel(t, piece.source?.name)}</bdi> · {piece.quantity}
          </span>
          <span className="od-status" data-status={status}>
            {label(t, status)}
          </span>
        </div>
      )}
      {piece.shortage_note && <p dir="auto">{piece.shortage_note}</p>}
      {piece.replacement && (
        <p>
          {t('المصدر البديل', 'Replacement')} · <bdi>{piece.replacement.source_name}</bdi>
        </p>
      )}
      {piece.replacement_for && (
        <p>
          {t('بدلاً من', 'Replaces')} <bdi>{piece.replacement_for.source_name}</bdi>
        </p>
      )}
      <footer className="piece-actions od-line">
        {status === 'in_transit' && (
          <>
            <p>
              {piece.order_cancelled
                ? t(
                    'أُلغي الطلب. تعود القطع لرصيد الأونلاين عند استلامها.',
                    'Cancelled. Stock returns online upon receipt.',
                  )
                : online
                  ? t('عند وصول القطع، عدّها ثم أكّد الاستلام.', 'Count the pieces before confirming receipt.')
                  : t('بانتظار تأكيد استلام الأونلاين', 'Awaiting receipt at the online store')}
            </p>
            {online && (
              <Button disabled={pending} onClick={() => run('receiveOrderAllocation', order.id, id)}>
                {t('تأكيد الاستلام بعد العدّ', 'Confirm counted receipt')}
              </Button>
            )}
          </>
        )}
        {!online && status === 'reserved' && !piece.order_cancelled && (
          <div className="od-stack">
            <div className="od-actions">
              <Button disabled={pending} onClick={() => run('handoffFulfillmentTask', id)}>
                {t('تأكيد التسليم للنقل', 'Confirm handoff')}
              </Button>
              <Button variant="outline" disabled={pending} onClick={() => setShortage(!shortage)}>
                {t('تبليغ نقص', 'Report shortage')}
              </Button>
            </div>
            {shortage && (
              <form
                className="od-stack"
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
                    maxLength={1000}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <Button type="submit" disabled={pending}>
                  {t('إرسال البلاغ', 'Send report')}
                </Button>
              </form>
            )}
          </div>
        )}
        {online &&
          status === 'shortage' &&
          order.can_cancel &&
          (piece.alternatives.length ? (
            <div className="od-actions">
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
                disabled={pending || !source}
                onClick={() => run('replaceOrderAllocation', order.id, id, Number(source))}
              >
                {t('اعتماد البديل', 'Confirm replacement')}
              </Button>
            </div>
          ) : (
            <p>{t('لا يوجد مصدر يملك الكمية المطلوبة.', 'No source has enough stock.')}</p>
          ))}
        <details className="op-messages">
          <summary>
            <MessageSquare size={16} aria-hidden="true" /> {t('رسائل التجهيز', 'Messages')} ({messages.length})
          </summary>
          {messages.map((message) => (
            <div key={message.id}>
              <strong>
                <bdi>{message.sender}</bdi>
              </strong>
              <p dir="auto">{message.body}</p>
            </div>
          ))}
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
            <Button type="submit" disabled={!draft.trim() || pending}>
              {t('إرسال', 'Send')}
            </Button>
          </form>
        </details>
      </footer>
    </div>
  );
}

function Customer({ order, open }) {
  const { t } = useDesk();
  const { name, email, phone } = contact(order);
  const delivery = order.shipping;
  return (
    <section className="slip-contact">
      <div>
        <h3>
          <UserRound aria-hidden="true" size={18} />
          {t('الزبون', 'Customer')}
        </h3>
        <button className="od-link" onClick={open}>
          <bdi>{name}</bdi>
          <ChevronLeft aria-hidden="true" size={16} />
        </button>
        {email && (
          <p>
            <bdi dir="ltr">{email}</bdi>
          </p>
        )}
        {(delivery?.recipient_phone || phone) && (
          <p>
            <bdi dir="ltr">{delivery?.recipient_phone || phone}</bdi>
          </p>
        )}
        <RefusalCount email={email} />
      </div>
      <div>
        <h3>
          <MapPin aria-hidden="true" size={18} />
          {t('التوصيل', 'Delivery')}
        </h3>
        {delivery?.recipient_name && (
          <strong>
            <bdi>{delivery.recipient_name}</bdi>
          </strong>
        )}
        <p>
          <bdi>
            {[delivery?.street, delivery?.city, delivery?.country].filter(Boolean).join(t('، ', ', ')) || '—'}
          </bdi>
        </p>
      </div>
    </section>
  );
}

export default function OrderDetails({ row, role, run, pending, openCustomer }) {
  const { t, Button, money, date, variant } = useDesk();
  const [routeOpen, setRouteOpen] = useState(false);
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
  const visitable = ['D', 'E'].includes(variant) && pieces.length > 0;
  return (
    <article className="op-main">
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
          <div className="od-line">
            <h3>{task ? t('القطع المطلوبة', 'Items to prepare') : t('ملخّص الطلب', 'Order summary')}</h3>
            {visitable && (
              <button className="od-control" onClick={() => setRouteOpen(true)}>
                <Route size={17} aria-hidden="true" />
                {t('مسار القطع', 'Track pieces')}
              </button>
            )}
          </div>
          {items.map((item, index) => (
            <section className="slip-item" key={item.id ?? index}>
              <ProductLine item={item}>
                {item.store && (
                  <small>
                    {t('الكمية', 'Quantity')} {item.quantity} · <bdi>{locationLabel(t, item.store)}</bdi>
                  </small>
                )}
              </ProductLine>
              {task && (
                <dl className="slip-route">
                  <div>
                    <dt>{t('المصدر', 'From')}</dt>
                    <dd>
                      <bdi>{locationLabel(t, row.source_name)}</bdi>
                    </dd>
                  </div>
                  <div>
                    <dt>{t('وجهة التسليم', 'Deliver to')}</dt>
                    <dd>
                      <bdi>{locationLabel(t, row.destination.name)}</bdi>
                    </dd>
                  </div>
                </dl>
              )}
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
          {!task && (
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
                  <Wallet size={19} aria-hidden="true" />
                  {label(t, row.payment_method)}
                </span>
                <strong>
                  {t('الإجمالي', 'Total')} <bdi dir="ltr">{money(row.total)}</bdi>
                </strong>
              </div>
            </div>
          )}
        </div>
        {!task && <Customer order={row} open={openCustomer} />}
      </div>
      {online && row.can_cancel && active.length > 0 && (
        <p role="status">
          {t('الحصص المستلمة بعد العدّ', 'Counted allocations')}{' '}
          <bdi dir="ltr">
            {received} / {active.length}
          </bdi>
        </p>
      )}
      {online && row.shipped_at && <Delivery order={row} />}
      {online && row.can_cancel && (
        <section className="od-stack op-shipping">
          <div className="od-line">
            <strong>
              {row.can_ship
                ? t('الطلب جاهز للشحن', 'Ready for shipment')
                : t('بانتظار اكتمال التجميع', 'Waiting for assembly')}
            </strong>
            <Button icon={Truck} disabled={!row.can_ship || pending} onClick={() => run('shipOrder', row.id)}>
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
            <Button variant="danger" disabled={pending} onClick={() => run('cancelOrder', row.id)}>
              {t('تأكيد الإلغاء', 'Confirm cancellation')}
            </Button>
          </details>
        </section>
      )}

      {routeOpen && visitable && <Journey pieces={pieces} close={() => setRouteOpen(false)} />}
    </article>
  );
}
