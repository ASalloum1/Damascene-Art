// Port of #63 online-order-B, with each route marker driven by current API custody.
import { useState } from 'react';
import { CheckCircle2, MapPin, MessageSquare, Package, Truck } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label, locationLabel } from './labels.js';
import { Delivery, RefusalCount } from './Refusals.jsx';
import './journey.css';

const stops = ['reserved', 'in_transit', 'received'];

function Journey({ piece, order, run, pending }) {
  const { t, Button } = useDesk();
  const [shortage, setShortage] = useState(false);
  const [source, setSource] = useState('');
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');
  const { id, status, destination, quantity, messages = [] } = piece;
  const from = locationLabel(t, piece.source?.name ?? piece.source_name);
  const online = Boolean(order);
  const current = status === 'shortage' ? 'reserved' : status;
  const position = stops.indexOf(current);
  const Icon = position === 2 ? CheckCircle2 : position === 1 ? Truck : MapPin;
  async function send(event) {
    event.preventDefault();
    if (draft.trim() && (await run('sendFulfillmentMessage', ...(online ? [order.id] : []), id, draft.trim())))
      setDraft('');
  }

  return (
    <article className="op-piece" id={'dashboard-allocation-' + id} data-custody={status}>
      <header className="op-piece-heading od-line">
        <div className="od-actions">
          <Package size={26} aria-hidden="true" />
          <div>
            <h3>
              <bdi>{piece.product_name}</bdi>
            </h3>
            <p>
              {t('من', 'From')} <bdi>{from}</bdi> · {t('الكمية', 'Quantity')} {quantity}
            </p>
          </div>
        </div>
        <span className="op-custody-tag">
          <Icon size={16} aria-hidden="true" />
          {label(t, status)}
        </span>
      </header>
      {position >= 0 && (
        <div className="op-track" style={{ '--route-progress': position / 2 }}>
          {stops.map((stop, n) => {
            const complete = position > n;
            return (
              <div key={stop} aria-current={current === stop ? 'step' : undefined}>
                <div className="op-marker-slot">
                  {current === stop ? (
                    <span className="op-location-marker">
                      <Package size={18} aria-hidden="true" />
                      <span>{t('هنا الآن', 'Here now')}</span>
                    </span>
                  ) : (
                    <span className={'op-stop-icon' + (complete ? ' op-stop-done' : '')}>
                      {complete ? (
                        <CheckCircle2 size={21} aria-hidden="true" />
                      ) : n === 1 ? (
                        <Truck size={21} aria-hidden="true" />
                      ) : (
                        <Package size={21} aria-hidden="true" />
                      )}
                    </span>
                  )}
                </div>
                <div className="op-stop-label">
                  <strong>
                    <bdi>{[from, t('النقل', 'Transport'), locationLabel(t, destination.name)][n]}</bdi>
                  </strong>
                  <span>{label(t, n === 0 && status === 'shortage' ? status : stop)}</span>
                </div>
              </div>
            );
          })}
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
      <footer className="op-piece-footer od-line">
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
        {status === 'received' && <p>{t('الاستلام مؤكّد بعد العدّ', 'Counted receipt confirmed')}</p>}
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
    </article>
  );
}

function Customer({ order, open }) {
  const { t, money, date, variant } = useDesk();
  const { name, email, phone } = contact(order);
  const shipping = order.shipping;
  return (
    <section className="op-customer od-surface">
      <div>
        <button className="od-link" onClick={open}>
          <bdi>{name}</bdi>
        </button>
        <p>
          <bdi dir="ltr">{email}</bdi>
        </p>
        <p>
          <bdi dir="ltr">{shipping?.recipient_phone ?? phone}</bdi>
        </p>
      </div>
      <div>
        <strong>{t('التوصيل', 'Delivery')}</strong>
        <p>
          <bdi>{shipping?.recipient_name}</bdi>
        </p>
        <p>
          <bdi>
            {[shipping?.street, shipping?.city, shipping?.country].filter(Boolean).join(t('، ', ', ')) || '—'}
          </bdi>
        </p>
        <small>
          <bdi dir="ltr">{date(order.placed_at ?? order.date)}</bdi>
        </small>
      </div>
      <div>
        <strong>
          {t('الإجمالي', 'Total')} <bdi dir="ltr">{money(order.total ?? order.amount)}</bdi>
        </strong>
        <p>{label(t, order.payment_method)}</p>
        {variant !== 'C' && <RefusalCount email={email} />}
      </div>
      {variant === 'C' && <RefusalCount email={email} />}
    </section>
  );
}

export default function OrderDetails({ row, role, run, pending, openCustomer }) {
  const { t, Button, money } = useDesk();
  const task = role === 'task';
  const online = role === 'online';
  const pieces = task
    ? [row]
    : row.items.flatMap((item) =>
        (item.allocations ?? []).map((allocation) => ({ ...allocation, product_name: item.product_name })),
      );
  const active = pieces.filter((piece) => piece.status !== 'replaced');
  const received = active.filter((piece) => piece.status === 'received').length;
  const waiting = active.filter((piece) => !['received', 'replaced'].includes(piece.status));
  const summary =
    online && row.can_cancel
      ? waiting.length
        ? t('الشحن ينتظر استكمال التجميع', 'Waiting for pieces before shipping')
        : t('اكتمل الاستلام، الطلب جاهز للشحن', 'All pieces received, ready to ship')
      : label(t, row.status);
  return (
    <article className="od-stack op-main">
      <header className="od-line">
        <h2>
          {task ? t('مهمة تجهيز', 'Fulfilment task') : t('تفاصيل الطلب', 'Order details')}{' '}
          <bdi dir="ltr">{row.order_number}</bdi>
        </h2>
        <Package size={25} aria-hidden="true" />
      </header>
      {!task && <Customer order={row} open={openCustomer} />}
      <section className="op-status od-actions" role="status">
        <Truck size={24} aria-hidden="true" />
        <div>
          <h3>{summary}</h3>
          {task ? (
            <p>
              {t('تسليم إلى', 'Deliver to')} <bdi>{locationLabel(t, row.destination.name)}</bdi>
            </p>
          ) : online ? (
            <p>
              {t('الحصص المستلمة بعد العدّ', 'Allocations received')}{' '}
              <bdi dir="ltr">
                {received} / {active.length}
              </bdi>
              {row.can_cancel && waiting.length > 0 && (
                <>
                  {' '}
                  ·{' '}
                  {waiting.map((item) => (
                    <bdi key={item.id}>
                      {' '}
                      {item.product_name} ({item.quantity}){' '}
                    </bdi>
                  ))}
                </>
              )}
            </p>
          ) : (
            <p>
              <bdi>{locationLabel(t, row.store)}</bdi>
            </p>
          )}
        </div>
      </section>
      {online && ['shipped', 'refused', 'completed'].includes(row.status) && row.shipped_at && (
        <Delivery order={row} />
      )}
      {pieces.length > 0 && (
        <section className="op-journey od-stack">
          <h3>{t('من المصدر إلى التجميع', 'From source to assembly')}</h3>
          {pieces.map((piece) => (
            <Journey key={piece.id} piece={piece} order={online ? row : null} run={run} pending={pending} />
          ))}
        </section>
      )}
      {!task && (
        <section className="od-surface od-stack">
          <h3>{t('ملخّص الطلب', 'Order summary')}</h3>
          {row.items.map((item, index) => (
            <div className="od-line" key={item.id ?? index}>
              <span>
                <bdi>{item.product_name}</bdi> × {item.quantity} <bdi>{locationLabel(t, item.store)}</bdi>
              </span>
              <bdi dir="ltr">{money(item.line_total ?? item.price)}</bdi>
            </div>
          ))}
          {row.discount > 0 && (
            <p>
              {t('الخصم', 'Discount')} <bdi dir="ltr">{money(row.discount)}</bdi>
            </p>
          )}
          {(row.shipping_fee ?? row.shipping?.shipping_fee) != null && (
            <div className="od-line">
              {t('الشحن', 'Shipping')}
              <bdi dir="ltr">{money(row.shipping_fee ?? row.shipping.shipping_fee)}</bdi>
            </div>
          )}
          {row.wrapping_fee > 0 && (
            <div className="od-line">
              {t('التغليف', 'Wrapping')}
              <bdi dir="ltr">{money(row.wrapping_fee)}</bdi>
            </div>
          )}
          <strong className="od-line">
            {t('الإجمالي', 'Total')} <bdi dir="ltr">{money(row.total ?? row.amount)}</bdi>
          </strong>
        </section>
      )}
      {online && row.can_cancel && (
        <section className="od-stack op-shipping">
          <div className="od-line">
            <h3>{t('التجميع والشحن', 'Assembly and shipment')}</h3>
            <Button icon={Truck} disabled={!row.can_ship || pending} onClick={() => run('shipOrder', row.id)}>
              {t('تأكيد تسليم الطرد لشركة الشحن', 'Confirm handoff to carrier')}
            </Button>
          </div>
          <details>
            <summary>{t('إلغاء الطلب قبل الشحن', 'Cancel before shipping')}</summary>
            {active.map((item) => (
              <p key={item.id}>
                <bdi>{item.product_name}</bdi> ·{' '}
                {item.status === 'received'
                  ? t('تعود إلى رصيد الأونلاين', 'Return to online stock')
                  : item.status === 'in_transit'
                    ? t('تبقى بالطريق حتى الاستلام', 'Remain in transit until received')
                    : item.status === 'shortage'
                      ? t('تبقى خارج المتاح حتى التحقق', 'Unavailable until verified')
                      : t('تعود إلى المصدر', 'Release at source')}
              </p>
            ))}
            <Button variant="danger" disabled={pending} onClick={() => run('cancelOrder', row.id)}>
              {t('تأكيد الإلغاء', 'Confirm cancellation')}
            </Button>
          </details>
        </section>
      )}
    </article>
  );
}
