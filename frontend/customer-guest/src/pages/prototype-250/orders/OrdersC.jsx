// «طلباتي» variant C (#250 prototype): orders grouped into current and past, each
// current order with its four-step progress; the order page is one column under a
// status stepper. Real API (useOrders, useOrder); ?state= forces loading, empty or error.
import { ArrowLeft, ArrowRight, Ban, Package, PackageSearch, Truck } from 'lucide-react';
import { Badge } from '../../../components/Badge.jsx';
import { Button } from '../../../components/Button.jsx';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { StoreFeedbackRowSlot } from '../../../components/reviews/StoreRating.jsx';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { formatDate, formatMoney, formatNumber, useAccountLanguage } from '../format.js';
import {
  CURRENT_STATUSES, ORDERS_COPY, addressLine, orderCount, orderLines, paymentLabel, productCount, receiptRows,
  shippingLabel, statusOf,
} from './orderCopy.js';
import { ReturnRequest } from './ReturnRequest.jsx';
import { StatusProgress } from './StatusProgress.jsx';
import { orderDate, useOrder, useOrders } from './useOrders.js';
import '../accountSurface.css';
import styles from './OrdersC.module.css';

function Money({ value, lang }) {
  const n = Number(value);
  const text = n < 0 ? `- ${formatMoney(-n, lang)}` : formatMoney(n, lang);
  return <bdi className="tabular">{text}</bdi>;
}

function CurrentOrder({ order, lang, onNavigate }) {
  const copy = ORDERS_COPY[lang];
  const status = statusOf(order, lang);
  return (
    <li className={styles.current}>
      <div className={styles.currentTop}>
        <div>
          <p className={styles.number}><bdi>{order.order_number}</bdi></p>
          <p className={styles.meta}>
            {formatDate(orderDate(order), lang)} · {productCount(order.items_count, lang)}
          </p>
        </div>
        <p className={styles.amount}><Money value={order.total_price} lang={lang} /></p>
      </div>
      <StatusProgress step={status.step} lang={lang} label={`${copy.status}: ${status.label}`} />
      <div className={styles.actions}>
        <Button variant="outline" size="sm" className="account-outline" onClick={() => onNavigate?.('my-orders', { orderId: order.id })}>
          {copy.viewOrder}
        </Button>
        <button type="button" className={styles.textAction} onClick={() => onNavigate?.('tracking', { orderId: order.id })}>
          <Truck size={16} aria-hidden="true" />
          {copy.track}
        </button>
      </div>
      <StoreFeedbackRowSlot order={order} />
    </li>
  );
}

function PastOrder({ order, lang, onNavigate }) {
  const copy = ORDERS_COPY[lang];
  const status = statusOf(order, lang);
  return (
    <li className={styles.past}>
      <div className={styles.pastMain}>
        <p className={styles.number}><bdi>{order.order_number}</bdi></p>
        <p className={styles.meta}>{formatDate(orderDate(order), lang)} · {productCount(order.items_count, lang)}</p>
      </div>
      <Badge text={status.label} variant={status.tone} />
      <p className={styles.amount}><Money value={order.total_price} lang={lang} /></p>
      <button
        type="button"
        className={styles.textAction}
        aria-label={`${copy.viewOrder} ${order.order_number}`}
        onClick={() => onNavigate?.('my-orders', { orderId: order.id })}
      >
        {copy.viewOrder}
      </button>
      <div className={styles.pastSlot}><StoreFeedbackRowSlot order={order} /></div>
    </li>
  );
}

function OrdersGroups({ onNavigate, lang }) {
  const copy = ORDERS_COPY[lang];
  const forced = usePrototypeState();
  const live = useOrders();
  const status = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : live.status;
  const orders = forced === 'empty' ? [] : live.orders;
  const current = orders.filter((order) => CURRENT_STATUSES.has(order.status));
  const past = orders.filter((order) => !CURRENT_STATUSES.has(order.status));

  return (
    <>
      <header className={styles.head}>
        <h1 className={styles.title}>{copy.title}</h1>
        <p className={styles.subtitle}>
          {status === 'ready' && orders.length > 0 ? `${orderCount(orders.length, lang)} · ${copy.subtitle}` : copy.subtitle}
        </p>
      </header>

      {status === 'loading' ? (
        <div className={styles.loading} role="status" aria-label={copy.loading}>
          <Skeleton variant="card" count={2} />
          <Skeleton variant="row" count={3} />
        </div>
      ) : status === 'error' ? (
        <div className={styles.empty}><EmptyState icon={PackageSearch} title={copy.errorTitle} description={copy.errorText} actionLabel={copy.retry} onAction={live.reload} /></div>
      ) : orders.length === 0 ? (
        <div className={styles.empty}><EmptyState icon={Package} title={copy.emptyTitle} description={copy.emptyText} actionLabel={copy.emptyAction} onAction={() => onNavigate?.('shop')} /></div>
      ) : (
        <div className={styles.groups}>
          <section aria-labelledby="orders-c-current">
            <h2 id="orders-c-current" className={styles.groupTitle}>
              {copy.current} <span className={styles.groupCount}>{formatNumber(current.length, lang)}</span>
            </h2>
            {current.length ? (
              <ul className={styles.currentList}>
                {current.map((order) => <CurrentOrder key={order.id} order={order} lang={lang} onNavigate={onNavigate} />)}
              </ul>
            ) : <p className={styles.none}>{copy.noCurrent}</p>}
          </section>
          {past.length ? (
            <section aria-labelledby="orders-c-past">
              <h2 id="orders-c-past" className={styles.groupTitle}>
                {copy.past} <span className={styles.groupCount}>{formatNumber(past.length, lang)}</span>
              </h2>
              <ul className={styles.pastList}>
                {past.map((order) => <PastOrder key={order.id} order={order} lang={lang} onNavigate={onNavigate} />)}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}

function OrderPage({ orderId, onNavigate, lang }) {
  const copy = ORDERS_COPY[lang];
  const forced = usePrototypeState();
  const live = useOrder(orderId);
  const status = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : forced === 'empty' ? 'missing' : live.status;
  const order = live.order;
  const Back = lang === 'en' ? ArrowLeft : ArrowRight;

  const backLink = (
    <button type="button" className={styles.back} onClick={() => onNavigate?.('my-orders')}>
      <Back size={16} aria-hidden="true" />
      {copy.back}
    </button>
  );

  if (status === 'loading') {
    return (
      <div className={styles.column}>
        {backLink}
        <div className={styles.loading} role="status" aria-label={copy.loadingOrder}>
          <Skeleton variant="card" count={1} />
          <Skeleton variant="row" count={3} />
        </div>
      </div>
    );
  }
  if (status !== 'ready' || !order) {
    return (
      <div className={styles.column}>
        {backLink}
        {status === 'missing'
          ? <div className={styles.empty}><EmptyState icon={PackageSearch} title={copy.missingTitle} description={copy.missingText} actionLabel={copy.back} onAction={() => onNavigate?.('my-orders')} /></div>
          : <div className={styles.empty}><EmptyState icon={PackageSearch} title={copy.detailErrorTitle} description={copy.errorText} actionLabel={copy.retry} onAction={live.reload} /></div>}
      </div>
    );
  }

  const orderStatus = statusOf(order, lang);
  const lines = orderLines(order, lang);
  const delivered = order.status === 'completed';
  const stopped = orderStatus.step < 0;

  return (
    <div className={styles.column}>
      {backLink}
      <header className={styles.hero}>
        <div className={styles.heroTop}>
          <div>
            <h1 className={styles.title}>{copy.order} <bdi>{order.order_number}</bdi></h1>
            <p className={styles.subtitle}>
              {formatDate(orderDate(order), lang)} · {productCount(order.items_count, lang)} · <Money value={order.total_price} lang={lang} />
            </p>
          </div>
          {!stopped ? (
            <Button variant="primary" size="sm" icon={<Truck size={16} aria-hidden="true" />} onClick={() => onNavigate?.('tracking', { orderId: order.id })}>
              {copy.track}
            </Button>
          ) : null}
        </div>
        {stopped ? (
          <div className={styles.stopped} role="status">
            <Ban size={20} aria-hidden="true" />
            <div>
              <p className={styles.stoppedTitle}>{copy.stoppedTitle(orderStatus.label)}</p>
              <p className={styles.stoppedText}>{copy.stoppedText}</p>
            </div>
          </div>
        ) : (
          <StatusProgress step={orderStatus.step} lang={lang} size="large" label={`${copy.status}: ${orderStatus.label}`} />
        )}
      </header>

      <section className={styles.section} aria-labelledby="order-c-products">
        <h2 id="order-c-products" className={styles.sectionTitle}>{copy.products}</h2>
        <ul className={styles.lines}>
          {lines.map((line) => (
            <li key={line.id} className={styles.line}>
              {line.image ? <img className={styles.thumb} src={line.image} alt="" loading="lazy" /> : <span className={styles.thumb} aria-hidden="true" />}
              <div className={styles.lineInfo}>
                <p className={styles.lineName}>{line.name}</p>
                <p className={styles.meta}>
                  {copy.quantity(formatNumber(line.count, lang))}
                  {line.count > 1 ? <> · <bdi className="tabular">{copy.unitPrice(formatMoney(line.unit, lang))}</bdi></> : null}
                </p>
              </div>
              <span className={styles.amount}><Money value={line.sum} lang={lang} /></span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="order-c-summary">
        <h2 id="order-c-summary" className={styles.sectionTitle}>{copy.summary}</h2>
        <dl className={styles.receipt}>
          {receiptRows(order, lang).map((row) => (
            <div key={row.key} className={styles.receiptRow}>
              <dt>{row.label}</dt>
              <dd><Money value={row.value} lang={lang} /></dd>
            </div>
          ))}
          <div className={`${styles.receiptRow} ${styles.receiptTotal}`}>
            <dt>{copy.total}</dt>
            <dd><Money value={order.total_price} lang={lang} /></dd>
          </div>
        </dl>
      </section>

      <section className={styles.section} aria-labelledby="order-c-delivery">
        <h2 id="order-c-delivery" className={styles.sectionTitle}>{copy.delivery}</h2>
        <dl className={styles.facts}>
          <div><dt>{copy.payment}</dt><dd>{paymentLabel(order, lang)}</dd></div>
          {order.shipping ? (
            <>
              <div><dt>{copy.shippingType}</dt><dd>{shippingLabel(order.shipping, lang)}</dd></div>
              <div><dt>{copy.address}</dt><dd><bdi>{addressLine(order.shipping, lang)}</bdi></dd></div>
            </>
          ) : null}
        </dl>
      </section>

      {delivered ? (
        <div className={styles.section}>
          <ReturnRequest order={order} lang={lang} submitReturn={live.submitReturn} headingId="order-c-return" />
        </div>
      ) : null}
    </div>
  );
}

export default function OrdersC({ onNavigate, params }) {
  const { lang, dir, theme } = useAccountLanguage();
  const orderId = params?.orderId ? Number(params.orderId) : null;

  return (
    <div className="account-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        {orderId
          ? <OrderPage key={orderId} orderId={orderId} onNavigate={onNavigate} lang={lang} />
          : <OrdersGroups onNavigate={onNavigate} lang={lang} />}
      </div>
    </div>
  );
}
