// #250 C, round 1 (f1d4ba25) with the owner's round 3 changes.
import { useCallback, useState } from 'react';
import { RequestNotes } from '../../myOrders/SentRequests.jsx';
import { useSentRequests } from '../../myOrders/useSentRequests.js';
import { requestStatus, sentRequestsCopyFor } from '../../myOrders/sentRequestsModel.js';
import { ArrowLeft, ArrowRight, Ban, Package, PackageSearch } from 'lucide-react';
import { Badge } from '../../../components/Badge.jsx';
import { Button } from '../../../components/Button.jsx';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { LoadErrorCard } from '../../../components/LoadErrorCard.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { StoreFeedbackRowSlot } from '../../../components/reviews/StoreRating.jsx';
import { useStoreRatingLink } from '../../../components/reviews/useStoreRatingLink.js';
import { useToast } from '../../../components/toastContext.js';
import { buildStorefrontUrl } from '../../../router/storefrontRoutes.js';
import { shownErrorMessage } from '../../../utils/customerApi.js';
import { SHIPPING_COPY } from '../../../utils/shippingCopy.js';
import { formatDate, formatNumber, paymentLabel, useAccountLanguage } from '../format.js';
import { formatCurrency } from '../../../utils/currency.js';
import { countWords } from '../../../../../shared/countWords.mjs';
import {
  CURRENT_STATUSES, ORDERS_COPY, addressLine, agreedWithStore, orderLines, productName, receiptRows,
  statusOf,
} from './orderCopy.js';
import { SplitReceipt } from './layouts/SplitReceipt.jsx';
import { ReturnRequest } from './ReturnRequest.jsx';
import { StatusProgress } from './StatusProgress.jsx';
import { orderDate, useOrder, useOrders, stepDates } from './useOrders.js';
import { pastRowDate } from './pastRowDate.mjs';
import '../accountSurface.css';
import styles from './OrdersC.module.css';

function Money({ value }) {
  return <bdi dir="ltr" className="tabular">{formatCurrency(value)}</bdi>;
}

function ProductNames({ lines, lang }) {
  return lines?.map((line) => {
    const name = productName(line, lang);
    return name ? (
      <p className={styles.productName} key={line.position ?? line.id}><bdi>{name}</bdi></p>
    ) : line.description ? (
      <p className={styles.productName} key={line.position} dir="auto">{line.description}</p>
    ) : null;
  });
}

function RequestCard({ request, lang, t, onNavigate }) {
  const status = requestStatus(request, t);
  const step = ['pending', 'processing', 'shipped', 'completed'].indexOf(request.customer_status);
  return (
    <li className={styles.current}>
      <div className={styles.currentTop}>
        <div>
          <p className={styles.number}>{t.types[request.type]} <bdi dir="ltr">#{request.id}</bdi></p>
          <ProductNames lines={request.items} lang={lang} />
          <p className={styles.meta}>
            {formatDate(request.created_at, lang)} · {t.products(request.items.length)}
            {request.organization?.name ? <> · <bdi>{request.organization.name}</bdi></> : null}
          </p>
        </div>
        {request.agreed_price != null ? (
          <p className={styles.amount}>{t.agreedPriceInline} <bdi dir="ltr">{formatCurrency(request.agreed_price)}</bdi></p>
        ) : null}
        {step < 0 ? <Badge text={status.label} variant={status.variant} /> : null}
      </div>
      {step >= 0 ? (
        <StatusProgress
          lang={lang}
          step={step}
          firstLabel={t.statuses.pending}
          dates={{ new: request.created_at, ...request.stage_dates }}
          label={status.label}
        />
      ) : null}
      <RequestNotes request={request} t={t} onNavigate={onNavigate} />
    </li>
  );
}

function RequestsGroup({ lang, onNavigate, live }) {
  const t = sentRequestsCopyFor(lang === 'en');
  const { requests, loading, failed } = live;
  return (
    <section aria-labelledby="orders-c-requests" className={styles.requestsGroup}>
      <h2 id="orders-c-requests" className={styles.groupTitle}>
        {t.blockTitle} <span className={`${styles.groupCount} centred-digits`}>{formatNumber(requests.length, lang)}</span>
      </h2>
      {loading ? <Skeleton variant="row" count={2} /> : failed ? (
        <LoadErrorCard compact title={t.loadError} description={shownErrorMessage(live.error, { lang })} retryLabel={ORDERS_COPY[lang].retry} onRetry={live.reload} />
      ) : requests.length ? (
        <ul className={styles.currentList}>
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} lang={lang} t={t} onNavigate={onNavigate} />
          ))}
        </ul>
      ) : (
        <p className={styles.none}>{t.empty}</p>
      )}
    </section>
  );
}

function OrderAmount({ order, lang }) {
  const amount = <p className={styles.amount}><Money value={order.total_price} /></p>;
  if (order.status !== 'shipped') return amount;
  const price = order.shipping?.pay_courier_separately ? order.shipping.agreed_shipping_price : null;
  if (price == null) return amount;
  const copy = ORDERS_COPY[lang];
  return (
    <div className={styles.total}>
      {amount}
      <p className={styles.courierPrice}>
        <Money value={price} /> {agreedWithStore(order) ? copy.shippingCost : copy.toCourierOnDelivery}
      </p>
    </div>
  );
}

function CurrentOrder({ order, lang, onNavigate }) {
  const copy = ORDERS_COPY[lang];
  const status = statusOf(order, lang);
  const dates = stepDates(order);
  return (
    <li className={styles.current}>
      <div className={styles.currentTop}>
        <div>
          <p className={styles.number}><bdi dir="ltr">{order.order_number}</bdi></p>
          <ProductNames lines={order.product_carts} lang={lang} />
          <p className={styles.meta}>
            {formatDate(orderDate(order), lang)} · {countWords('product', order.items_count, lang)}
          </p>
        </div>
        <div className={styles.actions}>
          <OrderAmount order={order} lang={lang} />
          <Button
            variant="outline"
            size="sm"
            aria-label={[copy.viewOrder, order.order_number].join(' ')}
            onClick={() => onNavigate?.('my-orders', { orderId: order.id })}
          >
            {copy.viewOrder}
          </Button>
        </div>
      </div>
      <StatusProgress step={status.step} lang={lang} dates={dates} label={[copy.stages, status.label].join(': ')} />
      <StoreFeedbackRowSlot order={order} />
    </li>
  );
}

function PastOrder({ order, lang, onNavigate }) {
  const copy = ORDERS_COPY[lang];
  const status = statusOf(order, lang);
  const shown = pastRowDate(order);
  return (
    <li className={styles.past}>
      <div className={styles.pastMain}>
        <p className={styles.number}><bdi dir="ltr">{order.order_number}</bdi></p>
        <ProductNames lines={order.product_carts} lang={lang} />
        <p className={styles.meta}>{copy[shown.kind === 'delivered' ? 'deliveredOn' : 'placedOn']}: {formatDate(shown.date, lang)} · {countWords('product', order.items_count, lang)}</p>
      </div>
      <Badge text={status.label} variant={status.tone} />
      <OrderAmount order={order} lang={lang} />
      <Button
        variant="outline"
        size="sm"
        className={styles.pastAction}
        aria-label={`${copy.viewOrder} ${order.order_number}`}
        onClick={() => onNavigate?.('my-orders', { orderId: order.id })}
      >
        {copy.viewOrder}
      </Button>
      <div className={styles.pastSlot}><StoreFeedbackRowSlot order={order} /></div>
    </li>
  );
}

function OrdersGroups({ onNavigate, lang }) {
  const copy = ORDERS_COPY[lang];
  const live = useOrders();
  const requests = useSentRequests();
  const { status, orders } = live;
  const current = orders.filter((order) => CURRENT_STATUSES.has(order.status));
  const past = orders.filter((order) => !CURRENT_STATUSES.has(order.status));

  return (
    <>
      <header className={styles.head}>
        <h1 className={`${styles.title} ${styles.pageTitle}`}>{copy.title}</h1>
        <p className={styles.subtitle}>
          {status === 'ready' && orders.length > 0 ? `${countWords('order', orders.length, lang)} · ${copy.subtitle}` : copy.subtitle}
        </p>
      </header>

      {status === 'loading' ? (
        <div className={styles.loading} role="status" aria-label={copy.loading}>
          <Skeleton variant="card" count={2} />
          <Skeleton variant="row" count={3} />
        </div>
      ) : status === 'error' ? (
        <LoadErrorCard title={copy.errorTitle} description={shownErrorMessage(live.error, { lang })} retryLabel={copy.retry} onRetry={live.reload} />
      ) : orders.length === 0 && !requests.requests.length ? (
        <div className={styles.groups}>
          <div className={styles.empty}><EmptyState icon={Package} title={copy.emptyTitle} description={copy.emptyText} actionLabel={copy.emptyAction} onAction={() => onNavigate?.('shop')} /></div>
          <RequestsGroup lang={lang} onNavigate={onNavigate} live={requests} />
        </div>
      ) : (
        <div className={styles.groups}>
          <section aria-labelledby="orders-c-current">
            <h2 id="orders-c-current" className={styles.groupTitle}>
              {copy.current} <span className={`${styles.groupCount} centred-digits`}>{formatNumber(current.length, lang)}</span>
            </h2>
            {current.length ? (
              <ul className={styles.currentList}>
                {current.map((order) => <CurrentOrder key={order.id} order={order} lang={lang} onNavigate={onNavigate} />)}
              </ul>
            ) : <p className={styles.none}>{copy.noCurrent}</p>}
          </section>
          <RequestsGroup lang={lang} onNavigate={onNavigate} live={requests} />
          {past.length ? (
            <section aria-labelledby="orders-c-past">
              <h2 id="orders-c-past" className={styles.groupTitle}>
                {copy.past} <span className={`${styles.groupCount} centred-digits`}>{formatNumber(past.length, lang)}</span>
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

function OrderReceipt({ order, lang }) {
  const copy = ORDERS_COPY[lang];
  const lines = orderLines(order, lang);
  // Older orders with a saved fee already show it in the "shipping" row of receiptRows.
  const courierPrice = order.shipping?.pay_courier_separately ? order.shipping.agreed_shipping_price : null;

  const products = (
    <section className={styles.section} aria-labelledby="order-c-products">
      <h2 id="order-c-products" className={styles.sectionTitle}>{copy.products}</h2>
      <ul className={styles.lines}>
        {lines.map((line) => (
          <li key={line.id} className={styles.line}>
            {line.image ? <img className={styles.thumb} width="72" height="72" src={line.image} alt="" loading="lazy" /> : <span className={styles.thumb} aria-hidden="true" />}
            <div className={styles.lineInfo}>
              <p className={styles.lineName}><bdi>{line.name}</bdi></p>
              <p className={styles.meta}>
                {copy.quantity(formatNumber(line.count, lang))}
                {line.count > 1 ? <> · <span className="tabular"><bdi dir="ltr">{formatCurrency(line.unit)}</bdi> {copy.unitPrice}</span></> : null}
              </p>
              {line.returnedOrdinals.length ? <Badge text={copy.returned(formatNumber(line.returnedOrdinals.length, lang))} variant="neutral" /> : null}
            </div>
            <span className={styles.amount}><Money value={line.sum} /></span>
          </li>
        ))}
      </ul>
    </section>
  );
  const summary = (
    <section className={`${styles.section} ${styles.summary}`} aria-labelledby="order-c-summary">
      <h2 id="order-c-summary" className={styles.sectionTitle}>{copy.summary}</h2>
      <dl className={styles.receipt}>
        {receiptRows(order, lang).map((row) => (
          <div key={row.key} className={styles.receiptRow}>
            <dt>{row.label}</dt>
            <dd><Money value={row.value} /></dd>
          </div>
        ))}
        {courierPrice != null ? (
          // Display only: the stored order total stays the products after the discount.
          <>
            <div className={`${styles.receiptRow} ${styles.receiptTotal}`} data-receipt-total>
              <dt>{copy.orderTotal}</dt>
              <dd><Money value={order.total_price} /></dd>
            </div>
            <div className={styles.receiptRow}>
              <dt>{agreedWithStore(order) ? copy.shipping : copy.courierShipping}</dt>
              <dd><Money value={courierPrice} /></dd>
            </div>
            <div className={`${styles.receiptRow} ${styles.receiptTotal}`}>
              <dt>{copy.grandTotal}</dt>
              <dd><Money value={Math.round((Number(order.total_price) + Number(courierPrice)) * 100) / 100} /></dd>
            </div>
          </>
        ) : (
          <div className={`${styles.receiptRow} ${styles.receiptTotal}`}>
            <dt>{copy.total}</dt>
            <dd><Money value={order.total_price} /></dd>
          </div>
        )}
      </dl>
    </section>
  );

  return <SplitReceipt products={products} summary={summary} summaryLabel={copy.summary} />;
}

/** #382: the button only asks; the Toast says where the invoice is going or why it is not. */
function ResendInvoice({ sendInvoice, lang }) {
  const copy = ORDERS_COPY[lang];
  const { showToast } = useToast();
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    const { ok, email, message } = await sendInvoice();
    showToast(ok
      ? { type: 'success', duration: 8000, message: <>{copy.invoiceOnItsWay} <bdi dir="ltr">{email}</bdi></> }
      : { type: 'error', duration: 8000, message });
    setSending(false);
  };

  return (
    <Button variant="outline" size="sm" loading={sending} onClick={send}>
      {sending ? copy.sendingInvoice : copy.resendInvoice}
    </Button>
  );
}

function OrderPage({ orderId, rateStore, onNavigate, onReplaceUrl, lang }) {
  const copy = ORDERS_COPY[lang];
  const live = useOrder(orderId);
  const { status, order } = live;
  const leaveRatingLink = useCallback(() => onReplaceUrl(buildStorefrontUrl('my-orders', { orderId })), [onReplaceUrl, orderId]);
  useStoreRatingLink({ asked: rateStore, order, onClosed: leaveRatingLink });
  const dates = stepDates(order);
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
          : <LoadErrorCard title={copy.detailErrorTitle} description={shownErrorMessage(live.error, { lang })} retryLabel={copy.retry} onRetry={live.reload} />}
      </div>
    );
  }

  const orderStatus = statusOf(order, lang);
  const delivered = order.status === 'completed';
  const stopped = orderStatus.step < 0;
  const abroad = agreedWithStore(order);
  // An order leaves only after its terms are agreed, and how it is paid is not recorded.
  const waitsForStore = abroad && (order.status === 'new' || order.status === 'processing');

  return (
    <div className={styles.column}>
      {backLink}
      <header className={styles.hero}>
        <div className={styles.heroTop}>
          <div>
            <h1 className={styles.title}>{copy.order} <bdi dir="ltr">{order.order_number}</bdi></h1>
            <p className={styles.subtitle}>
              {formatDate(orderDate(order), lang)} · {countWords('product', order.items_count, lang)} · <Money value={order.total_price} />
            </p>
          </div>
          {order.status !== 'cancelled' ? <ResendInvoice sendInvoice={live.sendInvoice} lang={lang} /> : null}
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
          <StatusProgress step={orderStatus.step} lang={lang} size="large" dates={dates} label={`${copy.stages}: ${orderStatus.label}`} />
        )}
      </header>

      <OrderReceipt order={order} lang={lang} />

      <section className={styles.section} aria-labelledby="order-c-delivery">
        <h2 id="order-c-delivery" className={styles.sectionTitle}>{copy.delivery}</h2>
        <dl className={styles.facts}>
          {waitsForStore ? (
            <div><dt>{copy.payment}</dt><dd className={styles.waits}>{SHIPPING_COPY[lang].abroad}</dd></div>
          ) : abroad ? null : (
            <div><dt>{copy.payment}</dt><dd><bdi>{paymentLabel(order, lang)}</bdi></dd></div>
          )}
          {order.shipping ? (
            <div><dt>{copy.address}</dt><dd><bdi>{addressLine(order.shipping, lang)}</bdi></dd></div>
          ) : null}
        </dl>
      </section>

      {delivered || (order.status === 'returned' && order.return_request) ? (
        <div className={styles.section}>
          <ReturnRequest order={order} lang={lang} submitReturn={live.submitReturn} />
        </div>
      ) : null}
    </div>
  );
}

export default function OrdersC({ onNavigate, onReplaceUrl, params }) {
  const { lang, dir, theme } = useAccountLanguage();
  const orderId = params?.orderId ? Number(params.orderId) : null;

  return (
    <div className="account-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        {orderId
          ? <OrderPage key={orderId} orderId={orderId} rateStore={Boolean(params.rateStore)} onNavigate={onNavigate} onReplaceUrl={onReplaceUrl} lang={lang} />
          : <OrdersGroups onNavigate={onNavigate} lang={lang} />}
      </div>
    </div>
  );
}
