import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { StoreRatingRow } from '../account/StoreRating';
import { errorText } from '../lib/answer';
import { counted, ORDERS, PIECES } from '../lib/count';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { useTitle } from '../lib/title';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import { SentRequests } from '../requests/SentRequests';
import { useSentRequests } from '../requests/sentRequests';
import { OrderPage } from './OrderPage';
import { agreedWithStore, courierPrice, CURRENT, orderDay, pastDay, productName, productPicture, stageDays, statusOf, useOrders, type Order } from './orders';
import { Stages } from './Stages';
import '../styles/orders.css';

/** /orders, and /orders/7 for one of them. */
export function Orders() {
  const { t } = useLang();
  const { id } = useParams();
  useTitle(t('طلباتي', 'My Orders'));
  return id === undefined ? <OrderList /> : <OrderPage key={id} id={Number(id)} />;
}

function OrderList() {
  const { t, lang } = useLang();
  const { data: orders, failed, error, retry } = useOrders(), { data: requests } = useSentRequests();
  const current = orders?.filter((order) => CURRENT.has(order.status)) ?? [], past = orders?.filter((order) => !CURRENT.has(order.status)) ?? [];
  const line = t('كل ما طلبته من المتجر، من الأحدث إلى الأقدم.', 'Everything you ordered from the store, newest first.');
  return (
    <div className="page orders">
      <PageHead title={t('طلباتي', 'My orders')}><p>{orders?.length ? `${counted(orders.length, lang, ORDERS, ['order', 'orders'])} · ${line}` : line}</p></PageHead>
      {!orders ? failed ? <Failed onRetry={retry}><strong>{t('تعذّر تحميل طلباتك', 'Could not load your orders')}.</strong> {errorText(error, lang)}</Failed> : <Waiting text={t('جارٍ تحميل الطلبات…', 'Loading orders…')} />
        : orders.length || requests?.length ? (
          <Group id="current" title={t('طلبات جارية', 'Current orders')} count={current.length}>
            {current.length ? <ul className="orders-now">{current.map((order) => <CurrentOrder key={order.id} order={order} />)}</ul> : <p>{t('لا طلبات جارية الآن.', 'No orders in progress right now.')}</p>}
          </Group>
        ) : (
          <Empty action={<Link className="solid" to="/shop">{t('تصفّح المتجر', 'Browse the shop')}</Link>}><p><strong>{t('لا طلبات بعد', 'No orders yet')}</strong></p><p>{t('حين تطلب من المتجر، تجد طلباتك هنا مع حالتها وتفاصيلها.', 'When you order from the store, your orders appear here with their status and details.')}</p></Empty>
        )}
      {orders && <SentRequests />}
      {past.length > 0 && <Group id="past" title={t('طلبات سابقة', 'Past orders')} count={past.length}><ul className="orders-past">{past.map((order) => <PastOrder key={order.id} order={order} />)}</ul></Group>}
    </div>
  );
}

const Group = ({ id, title, count, children }: { id: string; title: string; count: number; children: ReactNode }) => (
  <section className="orders-group" aria-labelledby={id}><h2 id={id}>{title} <bdi className="orders-count">{count}</bdi></h2>{children}</section>
);

function Names({ order }: { order: Order }) {
  const { lang } = useLang();
  return order.product_carts.map((line) => { const name = productName(line, lang); return name && <p key={line.id} className="order-name"><bdi>{name}</bdi></p>; });
}
/** The first photos of what is in it. */
function Photos({ order }: { order: Order }) {
  const photos = order.product_carts.flatMap((line) => productPicture(line) ?? []).slice(0, 3);
  return <div className="order-photos" aria-hidden="true">{photos.map((src, at) => <img key={at} src={src} alt="" onError={hideBroken} width={88} height={110} loading="lazy" />)}</div>;
}
function Amount({ order }: { order: Order }) {
  const { t } = useLang();
  const courier = order.status === 'shipped' ? courierPrice(order) : null;
  return (
    <div className="order-amount">
      <strong><Money amount={order.total_price} /></strong>
      {courier !== null && <p className="fine"><Money amount={courier} /> {agreedWithStore(order) ? t('تكلفة الشحن', 'shipping cost') : t('للمندوب عند الاستلام', 'to the courier on delivery')}</p>}
    </div>
  );
}
function Open({ order }: { order: Order }) {
  const { t } = useLang();
  return <Link className="quiet" to={`/orders/${order.id}`} aria-label={`${t('عرض الطلب', 'View order')} ${order.order_number}`}>{t('عرض الطلب', 'View order')}</Link>;
}

function CurrentOrder({ order }: { order: Order }) {
  const { t, lang } = useLang();
  const status = statusOf(order);
  return (
    <li className="panel order-now">
      <div className="order-top">
        <Photos order={order} />
        <div className="order-words">
          <p className="order-number"><bdi dir="ltr">{order.order_number}</bdi></p>
          <Names order={order} />
          <p className="fine">{dayOf(orderDay(order), lang)} · {counted(order.items_count, lang, PIECES, ['product', 'products'])}</p>
        </div>
        <div className="order-end"><Amount order={order} /><Open order={order} /></div>
      </div>
      <Stages step={status.step} days={stageDays(order)} label={`${t('مراحل الطلب', 'Order stages')}: ${status[lang]}`} />
    </li>
  );
}

function PastOrder({ order }: { order: Order }) {
  const { t, lang } = useLang();
  const { delivered, day } = pastDay(order);
  return (
    <li className="order-top order-past">
      <Photos order={order} />
      <div className="order-words">
        <p className="order-number"><bdi dir="ltr">{order.order_number}</bdi> <StatusBadge order={order} /></p>
        <Names order={order} />
        <p className="fine">{delivered ? t('تاريخ التسليم', 'Delivered') : t('تاريخ الطلب', 'Ordered')}: {dayOf(day, lang)} · {counted(order.items_count, lang, PIECES, ['product', 'products'])}</p>
        <StoreRatingRow order={order} />
      </div>
      <div className="order-end"><Amount order={order} /><Open order={order} /></div>
    </li>
  );
}

function StatusBadge({ order }: { order: Order }) {
  const { lang } = useLang();
  const status = statusOf(order);
  return <span className="badge" data-tone={order.status === 'completed' ? 'good' : order.status === 'returned' ? undefined : 'bad'}>{status[lang]}</span>;
}
