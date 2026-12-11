// «طلباتي» variant B (#250 prototype): the orders as a table, and an order page in
// two columns: the products and the receipt beside a summary of status, payment
// and delivery. Real API (useOrders, useOrder); ?state= forces loading, empty or error.
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Package, PackageSearch, Truck } from 'lucide-react';
import { Badge } from '../../../components/Badge.jsx';
import { Button } from '../../../components/Button.jsx';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { StoreFeedbackRowSlot } from '../../../components/reviews/StoreRating.jsx';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { formatDate, formatMoney, formatNumber, useAccountLanguage } from '../format.js';
import {
  ORDERS_COPY, addressLine, orderCount, orderLines, paymentLabel, productCount, receiptRows, shippingLabel, statusOf,
} from './orderCopy.js';
import { ReturnRequest } from './ReturnRequest.jsx';
import { orderDate, useOrder, useOrders } from './useOrders.js';
import '../accountSurface.css';
import styles from './OrdersB.module.css';

function Money({ value, lang }) {
  const n = Number(value);
  const text = n < 0 ? `- ${formatMoney(-n, lang)}` : formatMoney(n, lang);
  return <bdi className="tabular">{text}</bdi>;
}

function OrdersTable({ onNavigate, lang }) {
  const copy = ORDERS_COPY[lang];
  const forced = usePrototypeState();
  const live = useOrders();
  const status = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : live.status;
  const orders = forced === 'empty' ? [] : live.orders;
  const Forward = lang === 'en' ? ChevronRight : ChevronLeft;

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
          <Skeleton variant="row" count={5} />
        </div>
      ) : status === 'error' ? (
        <div className={styles.panel}>
          <div className={styles.empty}><EmptyState icon={PackageSearch} title={copy.errorTitle} description={copy.errorText} actionLabel={copy.retry} onAction={live.reload} /></div>
        </div>
      ) : orders.length === 0 ? (
        <div className={styles.panel}>
          <div className={styles.empty}><EmptyState icon={Package} title={copy.emptyTitle} description={copy.emptyText} actionLabel={copy.emptyAction} onAction={() => onNavigate?.('shop')} /></div>
        </div>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{copy.orderNumber}</th>
              <th scope="col">{copy.date}</th>
              <th scope="col">{copy.products}</th>
              <th scope="col">{copy.status}</th>
              <th scope="col" className={styles.numeric}>{copy.total}</th>
              <th scope="col"><span className={styles.visuallyHidden}>{copy.details}</span></th>
            </tr>
          </thead>
          {orders.map((order) => {
            const status = statusOf(order, lang);
            return (
              <tbody key={order.id} className={styles.group}>
                <tr className={styles.row}>
                  <th scope="row" className={styles.number}><bdi>{order.order_number}</bdi></th>
                  <td className={styles.date}>{formatDate(orderDate(order), lang)}</td>
                  <td className={styles.count}>{productCount(order.items_count ?? order.products_count, lang)}</td>
                  <td className={styles.status}><Badge text={status.label} variant={status.tone} /></td>
                  <td className={`${styles.numeric} ${styles.total}`}><Money value={order.total_price} lang={lang} /></td>
                  <td className={styles.action}>
                    <Button
                      variant="outline"
                      size="sm"
                      className="account-outline"
                      icon={<Forward size={16} aria-hidden="true" />}
                      iconPosition="end"
                      ariaLabel={`${copy.details}: ${copy.order} ${order.order_number}`}
                      onClick={() => onNavigate?.('my-orders', { orderId: order.id })}
                    >
                      {copy.details}
                    </Button>
                  </td>
                </tr>
                <tr className={styles.slotRow}>
                  <td colSpan={6}><StoreFeedbackRowSlot order={order} /></td>
                </tr>
              </tbody>
            );
          })}
        </table>
      )}
    </>
  );
}

function OrderDetail({ orderId, onNavigate, lang }) {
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
      <>
        {backLink}
        <div className={styles.loading} role="status" aria-label={copy.loadingOrder}>
          <Skeleton variant="row" count={4} />
        </div>
      </>
    );
  }
  if (status !== 'ready' || !order) {
    return (
      <>
        {backLink}
        <div className={styles.panel}>
          {status === 'missing'
            ? <div className={styles.empty}><EmptyState icon={PackageSearch} title={copy.missingTitle} description={copy.missingText} actionLabel={copy.back} onAction={() => onNavigate?.('my-orders')} /></div>
            : <div className={styles.empty}><EmptyState icon={PackageSearch} title={copy.detailErrorTitle} description={copy.errorText} actionLabel={copy.retry} onAction={live.reload} /></div>}
        </div>
      </>
    );
  }

  const orderStatus = statusOf(order, lang);
  const lines = orderLines(order, lang);
  const delivered = order.status === 'completed';

  return (
    <>
      {backLink}
      <header className={styles.detailHead}>
        <h1 className={styles.title}>{copy.order} <bdi>{order.order_number}</bdi></h1>
        <Badge text={orderStatus.label} variant={orderStatus.tone} />
      </header>

      <div className={styles.detail}>
        <div className={styles.main}>
          <section className={styles.panel} aria-labelledby="order-b-products">
            <h2 id="order-b-products" className={styles.panelTitle}>
              {copy.products} <span className={styles.muted}>({productCount(order.items_count, lang)})</span>
            </h2>
            <ul className={styles.lines}>
              {lines.map((line) => (
                <li key={line.id} className={styles.line}>
                  {line.image ? <img className={styles.thumb} src={line.image} alt="" loading="lazy" /> : <span className={styles.thumb} aria-hidden="true" />}
                  <div className={styles.lineInfo}>
                    <p className={styles.lineName}>{line.name}</p>
                    <p className={styles.lineMeta}>
                      {copy.quantity(formatNumber(line.count, lang))}
                      {line.count > 1 ? <> · <bdi className="tabular">{copy.unitPrice(formatMoney(line.unit, lang))}</bdi></> : null}
                    </p>
                  </div>
                  <span className={styles.lineTotal}><Money value={line.sum} lang={lang} /></span>
                </li>
              ))}
            </ul>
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

          {delivered ? (
            <div className={styles.panel}>
              <ReturnRequest order={order} lang={lang} submitReturn={live.submitReturn} headingId="order-b-return" />
            </div>
          ) : null}
        </div>

        <aside className={`${styles.panel} ${styles.aside}`} aria-labelledby="order-b-summary">
          <h2 id="order-b-summary" className={styles.panelTitle}>{copy.summary}</h2>
          <dl className={styles.facts}>
            <div><dt>{copy.status}</dt><dd><Badge text={orderStatus.label} variant={orderStatus.tone} /></dd></div>
            <div><dt>{copy.date}</dt><dd>{formatDate(orderDate(order), lang)}</dd></div>
            <div><dt>{copy.payment}</dt><dd>{paymentLabel(order, lang)}</dd></div>
            {order.shipping ? (
              <>
                <div><dt>{copy.shippingType}</dt><dd>{shippingLabel(order.shipping, lang)}</dd></div>
                <div><dt>{copy.address}</dt><dd><bdi>{addressLine(order.shipping, lang)}</bdi></dd></div>
              </>
            ) : null}
          </dl>
          <Button variant="primary" full icon={<Truck size={16} aria-hidden="true" />} onClick={() => onNavigate?.('tracking', { orderId: order.id })}>
            {copy.track}
          </Button>
        </aside>
      </div>
    </>
  );
}

export default function OrdersB({ onNavigate, params }) {
  const { lang, dir, theme } = useAccountLanguage();
  const orderId = params?.orderId ? Number(params.orderId) : null;

  return (
    <div className="account-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        {orderId
          ? <OrderDetail key={orderId} orderId={orderId} onNavigate={onNavigate} lang={lang} />
          : <OrdersTable onNavigate={onNavigate} lang={lang} />}
      </div>
    </div>
  );
}
