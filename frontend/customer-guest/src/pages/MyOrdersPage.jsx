import { useState, useEffect } from 'react';
import { Package } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Button } from '../components/Button.jsx';
import { Badge } from '../components/Badge.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import styles from './MyOrdersPage.module.css';

const AR_LOCALE = 'ar-EG';

function toArabicDigits(value) {
  if (value === null || value === undefined) return '';
  try {
    return Number(value).toLocaleString(AR_LOCALE);
  } catch {
    return String(value);
  }
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(AR_LOCALE, { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatTotal(total) {
  const n = Number(total);
  if (Number.isNaN(n)) return toArabicDigits(0);
  return n.toLocaleString(AR_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Keys are the normalized statuses from ApiPresenter::normalizeOrderStatus;
// the label comes from the API's status_label.
const STATUS_VARIANTS = {
  new:        'warning',
  processing: 'neutral',
  shipped:    'neutral',
  completed:  'success',
  cancelled:  'error',
  returned:   'error',
};

function mapStatus(order) {
  return {
    variant: STATUS_VARIANTS[order?.status] ?? 'neutral',
    label: order?.status_label || order?.status || 'الحالة غير معروفة',
  };
}

function orderDate(order) {
  return order?.placed_at ?? order?.created_at;
}

function OrderDetails({ orderId, onBack, onNavigate }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `${baseUrl}/api/customers/orders/${orderId}`,
          buildRequestInit({ method: 'GET', includeAuth: true, signal: controller.signal }),
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setOrder(data?.data?.order ?? null);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error(`OrderDetails: order ${orderId} request failed`, err);
        setError('تعذّر تحميل تفاصيل الطلب. حاول مرة أخرى.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, orderId]);

  const backButton = (
    <Button variant="outline" size="sm" onClick={onBack}>
      العودة إلى الطلبات
    </Button>
  );

  if (isLoading) return <Skeleton variant="row" count={4} />;
  if (error || !order) {
    return (
      <>
        <p className={styles.errorMsg}>{error || 'الطلب غير موجود.'}</p>
        {backButton}
      </>
    );
  }

  const { variant, label } = mapStatus(order);
  const shipping = order.shipping;
  const address = [shipping?.street, shipping?.city, shipping?.country].filter(Boolean).join('، ');

  return (
    <section aria-labelledby="order-details-heading" className={styles.details}>
      <div className={styles.itemHeader}>
        <h4 id="order-details-heading" className={styles.detailsHeading}>
          تفاصيل الطلب {order.order_number}
        </h4>
        <Badge text={label} variant={variant} />
      </div>

      <div className={styles.itemMeta}>
        <div className={styles.metaRow}>
          <span className={styles.metaLabel}>التاريخ:</span>
          <span className={styles.metaValue}>{formatDate(orderDate(order))}</span>
        </div>
        <div className={styles.metaRow}>
          <span className={styles.metaLabel}>الدفع:</span>
          <span className={styles.metaValue}>{order.payment_method_label}</span>
        </div>
        {shipping ? (
          <>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>الشحن:</span>
              <span className={styles.metaValue}>{shipping.shipping_type_label}</span>
            </div>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>العنوان:</span>
              <span className={styles.metaValue}>{address}</span>
            </div>
          </>
        ) : null}
      </div>

      <ul className={styles.lines} aria-label="منتجات الطلب">
        {(order.product_carts ?? []).map((line) => (
          <li key={line.id} className={styles.line}>
            <span className={styles.metaValue}>{line.product?.name ?? 'منتج غير متوفر'}</span>
            <span className={styles.metaLabel}>× {toArabicDigits(line.count)}</span>
            <span className={styles.metaTotal}>{formatTotal(line.sum_price)} ل.س</span>
          </li>
        ))}
      </ul>

      <dl className={styles.totals}>
        <div className={styles.metaRow}>
          <dt className={styles.metaLabel}>المجموع:</dt>
          <dd className={styles.metaValue}>{formatTotal(order.subtotal)} ل.س</dd>
        </div>
        {Number(order.discount) > 0 ? (
          <div className={styles.metaRow}>
            <dt className={styles.metaLabel}>الخصم:</dt>
            <dd className={styles.metaValue}>{formatTotal(order.discount)} ل.س</dd>
          </div>
        ) : null}
        <div className={styles.metaRow}>
          <dt className={styles.metaLabel}>الشحن:</dt>
          <dd className={styles.metaValue}>{formatTotal(order.shipping_cost)} ل.س</dd>
        </div>
        {Number(order.wrapping_cost) > 0 ? (
          <div className={styles.metaRow}>
            <dt className={styles.metaLabel}>التغليف:</dt>
            <dd className={styles.metaValue}>{formatTotal(order.wrapping_cost)} ل.س</dd>
          </div>
        ) : null}
        <div className={styles.metaRow}>
          <dt className={styles.metaLabel}>الإجمالي:</dt>
          <dd className={styles.metaTotal}>{formatTotal(order.total_price)} ل.س</dd>
        </div>
      </dl>

      <div className={styles.actions}>
        <Button
          variant="primary"
          size="sm"
          onClick={() => onNavigate?.('tracking', { orderId: order.id })}
        >
          تتبّع الطلب
        </Button>
        {backButton}
      </div>
    </section>
  );
}

export function MyOrdersPage({ onNavigate }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${baseUrl}/api/customers/orders`,
          buildRequestInit({
            method: 'GET',
            includeAuth: true,
            signal: controller.signal,
          }),
        );
        if (!res.ok) {
          // Graceful: any 4xx/5xx ⇒ empty state, no error banner.
          if (!cancelled) setOrders([]);
          return;
        }
        const data = await res.json().catch(() => ({}));
        // GET /api/customers/orders returns { data: { orders: [...] } }.
        const list = Array.isArray(data?.data?.orders) ? data.data.orders : [];
        const sorted = [...list].sort(
          (a, b) =>
            new Date(orderDate(b) ?? 0).getTime() - new Date(orderDate(a) ?? 0).getTime()
        );
        if (!cancelled) setOrders(sorted);
      } catch (err) {
        if (err.name === 'AbortError') return;
        if (!cancelled) setError('تعذّر الاتصال بالخادم. حاول مرة أخرى.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [baseUrl, buildRequestInit]);

  return (
    <div className={styles.page}>
      <SectionHeader title="طلباتي" subtitle="تتبّع حالة طلباتك السابقة" />

      <div className={styles.card}>
        <h3 className={styles.cardHeading}>
          <Package size={18} />
          سجل الطلبات
        </h3>

        {selectedOrderId ? (
          <OrderDetails
            orderId={selectedOrderId}
            onBack={() => setSelectedOrderId(null)}
            onNavigate={onNavigate}
          />
        ) : isLoading ? (
          <Skeleton variant="row" count={4} />
        ) : error ? (
          <p className={styles.errorMsg}>{error}</p>
        ) : orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="لم تقم بأي طلب بعد"
            description="اكتشف مجموعتنا وابدأ تجربتك الأولى."
            actionLabel="تصفّح المتجر"
            onAction={() => onNavigate?.('shop')}
          />
        ) : (
          <ul className={styles.list}>
            {orders.map((order) => {
              const { variant, label } = mapStatus(order);
              return (
                <li key={order.id} className={styles.item}>
                  <div className={styles.itemMain}>
                    <div className={styles.itemHeader}>
                      <span className={styles.orderNumber}>{order.order_number}</span>
                      <Badge text={label} variant={variant} />
                    </div>
                    <div className={styles.itemMeta}>
                      <div className={styles.metaRow}>
                        <span className={styles.metaLabel}>التاريخ:</span>
                        <span className={styles.metaValue}>{formatDate(orderDate(order))}</span>
                      </div>
                      <div className={styles.metaRow}>
                        <span className={styles.metaLabel}>الإجمالي:</span>
                        <span className={styles.metaTotal}>{formatTotal(order.total_price)} ل.س</span>
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    ariaLabel={`عرض تفاصيل الطلب ${order.order_number}`}
                    onClick={() => setSelectedOrderId(order.id)}
                  >
                    عرض التفاصيل
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default MyOrdersPage;
