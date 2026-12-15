import { isolatedList } from '../../../shared/inlineValue.jsx';
import { AR_LOCALE } from '../utils/locale.js';
import { customerFetch } from '../api/customerAuth.js';
import { useState, useEffect } from 'react';
import { Package, RotateCcw } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Button } from '../components/Button.jsx';
import { Badge } from '../components/Badge.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { StoreFeedbackRowSlot } from '../components/reviews/StoreRating.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { SentRequests } from './myOrders/SentRequests.jsx';
import { sentRequestsCopyFor } from './myOrders/sentRequestsModel.js';
import { useToast } from '../components/toastContext.js';
import { customerErrorMessage, readCustomerResponse } from '../utils/customerApi.js';
import styles from './MyOrdersPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';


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

// A refused unit comes back as items.<n>.unit_ordinal; it and any other 422
// field get the status text.
const RETURN_REQUEST_COPY = {
  lang: 'ar',
  byField: { order: 'يتاح طلب الإرجاع بعد تسليم الطلب.' },
  byStatus: {
    404: 'لم نجد هذا الطلب في حسابك.',
    409: 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.',
    422: 'تعذّر قبول أحد المنتجات المختارة، حدّث الصفحة وأعد الاختيار.',
  },
  fallback: 'تعذّر إرسال الطلب. حدّث الصفحة وحاول مرة أخرى.',
};

function orderDate(order) {
  return order?.placed_at ?? order?.created_at;
}

function OrderDetails({ orderId, onBack, onNavigate }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [returnSelection, setReturnSelection] = useState({});
  const [returnError, setReturnError] = useState('');
  const { showToast } = useToast();
  const [returnMessage, setReturnMessage] = useState('');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await customerFetch(
          `${baseUrl}/api/customers/orders/${orderId}`,
          buildRequestInit({ method: 'GET', signal: controller.signal }),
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
  const address = [shipping?.street, shipping?.city, shipping?.country].filter(Boolean);
  const delivered = order.status === 'completed';
  const hasOpenRequest = order.return_request?.status === 'open';

  function updateReturnUnit(key, update) {
    setReturnSelection((current) => ({
      ...current,
      [key]: { reason: 'customer_preference', note: '', ...current[key], ...update },
    }));
  }

  async function submitReturnRequest(event) {
    event.preventDefault();
    const items = Object.entries(returnSelection)
      .filter(([, selection]) => selection.selected)
      .map(([key, selection]) => {
        const [productCartId, unitOrdinal] = key.split(':').map(Number);
        return {
          product_cart_id: productCartId,
          unit_ordinal: unitOrdinal,
          reason: selection.reason,
          note: selection.note.trim() || null,
        };
      });
    if (!items.length) {
      setReturnError('اختر منتجاً واحداً على الأقل لطلب الإرجاع.');
      return;
    }

    setIsSubmittingReturn(true);
    setReturnError('');
    setReturnMessage('');
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/orders/${orderId}/return-requests`,
        buildRequestInit({
          method: 'POST',

          body: JSON.stringify({ items }),
        }),
      );
      const data = await readCustomerResponse(response, RETURN_REQUEST_COPY);
      const request = data?.data?.request;
      setOrder((current) => ({ ...current, return_request: request }));
      setReturnSelection({});
      setReturnMessage(`تم إرسال طلب الإرجاع. احتفظ بالمرجع ${request.reference_code}.`);
    } catch (requestError) {
      // #243 round 2: sending the request is an operation, so its failure is a Toast; the
      // section's own check («اختر منتجاً…») stays in the form.
      showToast({ message: customerErrorMessage(requestError, RETURN_REQUEST_COPY), type: 'error' });
    } finally {
      setIsSubmittingReturn(false);
    }
  }

  return (
    <section aria-labelledby="order-details-heading" className={styles.details}>
      <div className={styles.itemHeader}>
        <h4 id="order-details-heading" className={styles.detailsHeading}>
          تفاصيل الطلب <bdi dir="ltr">{order.order_number}</bdi>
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
              <span className={styles.metaValue}>{isolatedList(address, '، ')}</span>
            </div>
          </>
        ) : null}
      </div>

      <ul className={styles.lines} aria-label="منتجات الطلب">
        {(order.product_carts ?? []).map((line) => (
          <li key={line.id} className={styles.line}>
            <span className={styles.metaValue}>{line.product?.name != null ? <bdi>{line.product.name}</bdi> : 'منتج غير متوفر'}</span>
            <span className={styles.metaLabel}>× {toArabicDigits(line.count)}</span>
            <span className={styles.metaTotal}>{formatTotal(line.sum_price)} $</span>
          </li>
        ))}
      </ul>

      <dl className={styles.totals}>
        <div className={styles.metaRow}>
          <dt className={styles.metaLabel}>المجموع:</dt>
          <dd className={styles.metaValue}>{formatTotal(order.subtotal)} $</dd>
        </div>
        {Number(order.discount) > 0 ? (
          <div className={styles.metaRow}>
            <dt className={styles.metaLabel}>الخصم:</dt>
            <dd className={styles.metaValue}>{formatTotal(order.discount)} $</dd>
          </div>
        ) : null}
        <div className={styles.metaRow}>
          <dt className={styles.metaLabel}>الشحن:</dt>
          <dd className={styles.metaValue}>{formatTotal(order.shipping_cost)} $</dd>
        </div>
        {Number(order.wrapping_cost) > 0 ? (
          <div className={styles.metaRow}>
            <dt className={styles.metaLabel}>التغليف:</dt>
            <dd className={styles.metaValue}>{formatTotal(order.wrapping_cost)} $</dd>
          </div>
        ) : null}
        <div className={styles.metaRow}>
          <dt className={styles.metaLabel}>الإجمالي:</dt>
          <dd className={styles.metaTotal}>{formatTotal(order.total_price)} $</dd>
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

      {delivered ? (
        <section className={styles.returnSection} aria-labelledby="return-request-heading">
          <div className={styles.returnHeading}>
            <RotateCcw size={18} aria-hidden="true" />
            <div>
              <h5 id="return-request-heading">طلب إرجاع اختياري</h5>
              <p>اختر المنتجات التي ترغب بمراجعتها في أحد الفروع. لا يؤكد هذا الطلب استلام المنتج أو ردّ المبلغ.</p>
            </div>
          </div>

          {order.return_request ? (
            <div className={styles.returnRequestStatus} role="status">
              <strong>{hasOpenRequest ? 'طلبك قيد المتابعة' : 'آخر طلب إرجاع'}</strong>
              <span>المرجع: <bdi dir="ltr">{order.return_request.reference_code}</bdi></span>
              <ul>
                {order.return_request.items.map((item) => (
                  <li key={item.id}>
                    <bdi>{item.product?.name || 'منتج من الطلب'}</bdi>، المنتج {toArabicDigits(item.unit_ordinal)} · {item.status === 'promised' ? 'متاح للإحضار لاحقاً' : item.status === 'received' ? 'تم استلامه' : item.status === 'retained' ? 'أُغلقت المتابعة' : item.status === 'rejected' ? 'لم يُقبل' : 'بانتظار مراجعة الفرع'}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {!hasOpenRequest ? (
            <form className={styles.returnForm} onSubmit={submitReturnRequest}>
              <fieldset className={styles.returnLines}>
                <legend>اختر المنتجات وحدّد السبب لكل منتج</legend>
                {(order.product_carts ?? []).map((line) => {
                  const productName = line.product?.name || 'منتج غير متوفر';
                  return Array.from({ length: Number(line.count) || 0 }, (_, index) => {
                    const ordinal = index + 1;
                    const key = `${line.id}:${ordinal}`;
                    const selection = returnSelection[key] ?? {};
                    return (
                      <div className={styles.returnUnit} key={key}>
                        <label className={styles.returnUnitChoice}>
                          <input
                            type="checkbox"
                            aria-label={`طلب إرجاع المنتج ${ordinal} من ${productName}`}
                            checked={Boolean(selection.selected)}
                            onChange={(event) => updateReturnUnit(key, { selected: event.target.checked })}
                          />
                          <span>
                            <strong><bdi>{productName}</bdi></strong>
                            <small>المنتج {toArabicDigits(ordinal)} من الطلب · {formatTotal(Number(line.sum_price || 0) / Math.max(1, Number(line.count) || 1))} $</small>
                          </span>
                        </label>
                        {selection.selected ? (
                          <div className={styles.returnUnitFields}>
                            <label>
                              سبب الطلب
                              <select
                                aria-label={`سبب طلب الإرجاع للمنتج ${ordinal}`}
                                value={selection.reason || 'customer_preference'}
                                onChange={(event) => updateReturnUnit(key, { reason: event.target.value })}
                              >
                                <option value="customer_preference">رغبة الزبون</option>
                                <option value="store_error">خطأ من المتجر</option>
                                <option value="arrival_damage">تلف عند الوصول</option>
                              </select>
                            </label>
                            <label>
                              ملاحظة اختيارية
                              <textarea
                                dir="auto"
                                aria-label={`ملاحظة المنتج ${ordinal}`}
                                rows={2}
                                maxLength={1000}
                                value={selection.note || ''}
                                onChange={(event) => updateReturnUnit(key, { note: event.target.value })}
                              />
                            </label>
                          </div>
                        ) : null}
                      </div>
                    );
                  });
                })}
              </fieldset>
              {returnError ? <p className={styles.returnError} role="alert">{returnError}</p> : null}
              {returnMessage ? <p className={styles.returnSuccess} role="status">{returnMessage}</p> : null}
              <Button type="submit" variant="outline" loading={isSubmittingReturn} disabled={isSubmittingReturn}>
                إرسال طلب الإرجاع
              </Button>
            </form>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}

// Variant A: the current page, unchanged (#250 prototype).
function MyOrdersPageA({ onNavigate, params }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [orders, setOrders] = useState([]);
  const selectedOrderId = params?.orderId ? Number(params.orderId) : null;
  // The requests block reads in Arabic or English; the rest of the page is Arabic-only today.
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const requestCopy = sentRequestsCopyFor(english);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    (async () => {
      try {
        const res = await customerFetch(
          `${baseUrl}/api/customers/orders`,
          buildRequestInit({
            method: 'GET',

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
      {/* Approved placement (#244 design C): the requests block sits above «سجل الطلبات». */}
      {selectedOrderId ? null : <SentRequests t={requestCopy} english={english} onNavigate={onNavigate} />}

      <div className={styles.card}>
        <h3 className={styles.cardHeading}>
          <Package size={18} />
          سجل الطلبات
        </h3>

        {selectedOrderId ? (
          <OrderDetails
            orderId={selectedOrderId}
            onBack={() => onNavigate?.('my-orders')}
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
                      <span className={styles.orderNumber}><bdi dir="ltr">{order.order_number}</bdi></span>
                      <Badge text={label} variant={variant} />
                    </div>
                    <div className={styles.itemMeta}>
                      <div className={styles.metaRow}>
                        <span className={styles.metaLabel}>التاريخ:</span>
                        <span className={styles.metaValue}>{formatDate(orderDate(order))}</span>
                      </div>
                      <div className={styles.metaRow}>
                        <span className={styles.metaLabel}>الإجمالي:</span>
                        <span className={styles.metaTotal}>{formatTotal(order.total_price)} $</span>
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    ariaLabel={`عرض تفاصيل الطلب ${order.order_number}`}
                    onClick={() => onNavigate?.('my-orders', { orderId: order.id })}
                  >
                    عرض التفاصيل
                  </Button>
                  <StoreFeedbackRowSlot order={order} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// PROTOTYPE ONLY (#250): ?variant=A|B|C picks the design; the switcher shows in development.
const MyOrdersPageVariants = createVariantPage('orders', [
  { key: 'A', name: { ar: 'القائمة الحالية', en: 'Current list' }, Component: MyOrdersPageA },
  { key: 'C', name: { ar: 'مجموعات وخط زمني', en: 'Groups and timeline' }, Component: lazy(() => import('./prototype-250/orders/OrdersC.jsx')) },
], { states: true });

export function MyOrdersPage(props) {
  return <MyOrdersPageVariants {...props} />;
}

export default MyOrdersPage;
