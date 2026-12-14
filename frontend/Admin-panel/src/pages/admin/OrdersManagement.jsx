import { isolatedList } from '../../../../shared/inlineValue.jsx';
import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Eye,
  ShoppingCart,
  FileText,
  Package,
  Truck,
  CheckCircle2,
  AlertTriangle,
  Save,
} from 'lucide-react';
import DataTable from '../../components/ui/DataTable.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Tabs from '../../components/ui/Tabs.jsx';
import FilterBar from '../../components/ui/FilterBar.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Button from '../../components/ui/Button.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Timeline from '../../components/ui/Timeline.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  describeApiError,
  fetchOrder,
  fetchOrders,
  serverFieldErrors,
  updateOrderStatus,
} from '../../api/adminApi.js';
import { formatCurrency, formatDate, toLatinNum } from '../../utils/formatters.js';
import styles from './OrdersManagement.module.css';

// Backend status keys (ApiPresenter::normalizeOrderStatus) and their labels.
const STATUSES = [
  { value: 'new',        label: 'جديد',        variant: 'warning' },
  { value: 'processing', label: 'قيد التجهيز', variant: 'info' },
  { value: 'shipped',    label: 'تم الشحن',    variant: 'purple' },
  { value: 'completed',  label: 'تم التسليم',  variant: 'success' },
  { value: 'cancelled',  label: 'ملغي',        variant: 'danger' },
  { value: 'returned',   label: 'مرتجع',       variant: 'default' },
];
const STATUS_BY_KEY = Object.fromEntries(STATUSES.map((s) => [s.value, s]));
const STATUS_OPTIONS = STATUSES.map(({ value, label }) => ({ value, label }));

// ApiPresenter::normalizePaymentMethod keys and their labels.
const PAYMENT_OPTIONS = [
  { value: 'credit_card',      label: 'بطاقة ائتمان' },
  { value: 'cash_on_delivery', label: 'دفع عند التسليم' },
  { value: 'bank_transfer',    label: 'تحويل بنكي' },
  { value: 'paypal',           label: 'PayPal' },
];

const PAGE_SIZE = 10;

// Sortable columns (#243): the amount, and the date the order was placed.
const SORT_VALUE = {
  amount: (row) => row.amount,
  date: (row) => Date.parse(row.date) || 0,
};

// Order status → timeline step index; cancelled and returned leave the line.
const TIMELINE_STEPS = ['new', 'processing', 'shipped', 'completed'];
const TIMELINE_ICONS = [FileText, Package, Truck, CheckCircle2];

const SERVER_FIELD = { status: 'status' };
const SERVER_MESSAGES = { status: 'اختر حالة صالحة للطلب' };

function statusLabel(order) {
  return STATUS_BY_KEY[order?.status]?.label || order?.status_label || '—';
}

/** Backend order → table row (keeps the raw order for the details view). */
function toRow(order) {
  return {
    id: order.id,
    orderNumber: order.order_number || `#${order.id}`,
    store: order.store || '—',
    storeNames: (order.stores || []).map((s) => s.name),
    customer: order.customer || order.shipping?.recipient_name || '—',
    email: order.email || '',
    productsCount: Number(order.products_count || 0),
    amount: Number(order.amount || 0),
    paymentMethod: order.payment_method,
    paymentLabel: order.payment_method_label || '—',
    status: order.status,
    date: order.date || order.created_at,
    raw: order,
  };
}

function StatusBadge({ status }) {
  const meta = STATUS_BY_KEY[status];
  return <Badge text={meta?.label || status || '—'} variant={meta?.variant || 'default'} />;
}

export default function OrdersManagementPage({ navigationOptions = {} }) {
  const { showToast } = useToast();

  // Data
  const [orders, setOrders]       = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Filters
  const [activeTab, setActiveTab]   = useState('all');
  const [search, setSearch]         = useState('');
  const [storeFilter, setStore]     = useState('');
  const [paymentFilter, setPayment] = useState('');
  const [page, setPage]             = useState(1);
  const [pageSize, setPageSize]     = useState(PAGE_SIZE);
  const [sort, setSort]             = useState({ key: '', direction: 'asc' });

  // Details modal
  const [viewOrder, setViewOrder]       = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState(null);
  const [detailsKey, setDetailsKey]     = useState(0);
  const [nextStatus, setNextStatus]     = useState('');
  const [statusError, setStatusError]   = useState('');
  const [isSaving, setIsSaving]         = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchOrders({ signal: controller.signal })
      .then((data) => {
        setOrders((data?.orders || []).map(toRow));
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('OrdersManagementPage: loading orders failed', error);
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  // Fresh details for the open order: GET /api/admin/orders/{id}.
  const viewOrderId = viewOrder?.id;
  useEffect(() => {
    const requestedOrderId = Number(navigationOptions?.orderId);
    if (!requestedOrderId) return;
    setViewOrder((current) => (Number(current?.id) === requestedOrderId ? current : { id: requestedOrderId }));
    // The status list starts at the order's real status once its details arrive (#243).
    setNextStatus('');
    setStatusError('');
    setDetailsKey((key) => key + 1);
  }, [navigationOptions?.orderId, navigationOptions?.navNonce]);

  useEffect(() => {
    if (!viewOrderId) return undefined;
    const controller = new AbortController();
    setDetailsLoading(true);
    setDetailsError(null);
    fetchOrder(viewOrderId, { signal: controller.signal })
      .then((data) => {
        if (!data?.order) return;
        setViewOrder(data.order);
        // Keep a status the admin already picked; an order opened from a link has none yet.
        setNextStatus((current) => current || data.order.status);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error(`OrdersManagementPage: loading order ${viewOrderId} failed`, error);
        setDetailsError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailsLoading(false);
      });
    return () => controller.abort();
  }, [viewOrderId, detailsKey]);

  const storeOptions = useMemo(() => {
    const names = new Set(orders.flatMap((o) => o.storeNames));
    return [...names].sort().map((name) => ({ value: name, label: name }));
  }, [orders]);

  const tabs = useMemo(() => {
    const counts = Object.fromEntries(STATUSES.map(({ value }) => [value, 0]));
    for (const order of orders) {
      if (counts[order.status] !== undefined) counts[order.status] += 1;
    }
    return [
      { id: 'all', label: 'الكل', count: orders.length },
      ...STATUSES.map((status) => ({ ...status, id: status.value, count: counts[status.value] })),
    ];
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const matchTab     = activeTab === 'all' || o.status === activeTab;
      const matchSearch  = !q
        || o.orderNumber.toLowerCase().includes(q)
        || o.customer.toLowerCase().includes(q);
      const matchStore   = !storeFilter || o.storeNames.includes(storeFilter);
      const matchPayment = !paymentFilter || o.paymentMethod === paymentFilter;
      return matchTab && matchSearch && matchStore && matchPayment;
    });
  }, [orders, activeTab, search, storeFilter, paymentFilter]);

  const sorted = useMemo(() => {
    const value = SORT_VALUE[sort.key];
    if (!value) return filtered;
    const factor = sort.direction === 'desc' ? -1 : 1;
    return [...filtered].sort((a, b) => (value(a) - value(b)) * factor);
  }, [filtered, sort]);

  const pagedRows = useMemo(
    () => sorted.slice((page - 1) * pageSize, page * pageSize),
    [sorted, page, pageSize],
  );

  const resetFilters = () => {
    setSearch('');
    setStore('');
    setPayment('');
    setPage(1);
  };

  const openDetails = useCallback((row) => {
    setViewOrder(row.raw);
    setNextStatus(row.status);
    setStatusError('');
  }, []);

  const closeDetails = useCallback(() => {
    if (isSaving) return;
    setViewOrder(null);
    setDetailsError(null);
  }, [isSaving]);

  async function handleSaveStatus(event) {
    event.preventDefault();
    if (!viewOrder) return;
    if (!STATUS_BY_KEY[nextStatus]) {
      setStatusError('اختر حالة الطلب');
      return;
    }
    if (nextStatus === viewOrder.status) {
      setStatusError('هذه هي حالة الطلب الحالية، اختر حالة أخرى');
      return;
    }

    setIsSaving(true);
    setStatusError('');
    try {
      const data = await updateOrderStatus(viewOrder.id, nextStatus);
      const updated = data?.order;
      if (updated) {
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? toRow(updated) : o)));
      }
      showToast({
        message: `تم تغيير حالة الطلب ${viewOrder.order_number} إلى «${STATUS_BY_KEY[nextStatus].label}»`,
        type: 'success',
      });
      setViewOrder(null);
    } catch (error) {
      console.error(`OrdersManagementPage.handleSaveStatus: order ${viewOrder.id}`, error);
      // A 422 names the invalid field; anything else (a 500 included) gets
      // the generic Arabic message under the select.
      const fieldErrors = serverFieldErrors(error, SERVER_FIELD, SERVER_MESSAGES);
      const message = describeApiError(error, 'تعذّر تحديث حالة الطلب، حاول مرة أخرى');
      setStatusError(fieldErrors.status || message);
      showToast({ message, type: 'error' });
    } finally {
      setIsSaving(false);
    }
  }

  const headers = useMemo(() => [
    { key: 'orderNumber', label: 'رقم الطلب', render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
    { key: 'store', label: 'المتجر', render: (value) => <bdi>{value ?? '—'}</bdi> },
    {
      key: 'customer',
      label: 'العميل',
      render: (val, row) => (
        <div className={styles.customerCell}>
          <span className={styles.customerName}><bdi>{val}</bdi></span>
          {row.email ? <span className={styles.customerEmail}><bdi dir="ltr">{row.email}</bdi></span> : null}
        </div>
      ),
    },
    {
      key: 'productsCount',
      label: 'المنتجات',
      render: (val) => `${toLatinNum(val)} منتج`,
    },
    {
      key: 'amount',
      label: 'المبلغ',
      sortable: true,
      render: (val) => formatCurrency(val),
    },
    { key: 'paymentLabel', label: 'طريقة الدفع' },
    {
      key: 'status',
      label: 'الحالة',
      render: (val) => <StatusBadge status={val} />,
    },
    {
      key: 'date',
      label: 'تاريخ الطلب',
      sortable: true,
      render: (val) => formatDate(val),
    },
    {
      key: 'actions',
      label: 'إجراءات',
      render: (_, row) => (
        <ActionMenu
          actions={[
            { label: 'عرض التفاصيل', icon: Eye, onClick: () => openDetails(row) },
          ]}
        />
      ),
    },
  ], [openDetails]);

  const timeline = useMemo(() => {
    if (!viewOrder) return null;
    const currentIdx = TIMELINE_STEPS.indexOf(viewOrder.status);
    const leftLine = currentIdx === -1;
    return {
      note: leftLine
        ? (viewOrder.status === 'cancelled' ? 'تم إلغاء الطلب' : 'تم إرجاع الطلب')
        : null,
      steps: TIMELINE_STEPS.map((key, i) => ({
        label: STATUS_BY_KEY[key].label,
        icon: TIMELINE_ICONS[i],
        done: !leftLine && i < currentIdx,
        active: !leftLine && i === currentIdx,
      })),
    };
  }, [viewOrder]);

  const shipping = viewOrder?.shipping;
  const items = viewOrder?.items || [];

  return (
    <div className={`${styles.page} page-enter`} aria-labelledby="page-title">
      {/* Header */}
      <div className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <ShoppingCart size={32} strokeWidth={2} />
        </div>
        <div>
          <h1 id="page-title" className={styles.pageTitle}>إدارة الطلبات</h1>
          <p className={styles.pageSubtitle}>متابعة حالات الطلبات ومعالجتها من الاستلام حتى التسليم</p>
        </div>
      </div>

      {/* Status Tabs */}
      <div className={styles.tabsContainer} role="group" aria-label="تصفية حسب الحالة">
        <Tabs
          tabs={tabs}
          activeTab={activeTab}
          onChange={(id) => {
            setActiveTab(id);
            setPage(1);
          }}
          variant="pills"
        />
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={[
          {
            type: 'search',
            placeholder: 'بحث برقم الطلب أو اسم العميل...',
            value: search,
            onChange: (val) => {
              setSearch(val);
              setPage(1);
            },
          },
          {
            type: 'select',
            label: 'المتجر',
            placeholder: 'الكل',
            value: storeFilter,
            onChange: (val) => {
              setStore(val);
              setPage(1);
            },
            options: storeOptions,
          },
          {
            type: 'select',
            label: 'طريقة الدفع',
            placeholder: 'الكل',
            value: paymentFilter,
            onChange: (val) => {
              setPayment(val);
              setPage(1);
            },
            options: PAYMENT_OPTIONS,
          },
        ]}
        onReset={resetFilters}
        activeCount={[search, storeFilter, paymentFilter].filter(Boolean).length}
      />

      {/* Table */}
      <div className={styles.tableCard}>
        {loadError ? (
          <div role="alert">
            <EmptyState
              icon={AlertTriangle}
              title="تعذّر تحميل الطلبات"
              description={describeApiError(loadError)}
              actionLabel="إعادة المحاولة"
              onAction={reload}
            />
          </div>
        ) : (
          <DataTable
            headers={headers}
            rows={pagedRows}
            sortKey={sort.key}
            sortDirection={sort.direction}
            onSort={(key, direction) => {
              setSort({ key, direction });
              setPage(1);
            }}
            loading={isLoading}
            emptyState={
              orders.length === 0 ? (
                <EmptyState
                  icon={ShoppingCart}
                  title="لا توجد طلبات بعد"
                  description="ستظهر الطلبات هنا فور أن يُتمّ العملاء أول عملية شراء."
                />
              ) : (
                <EmptyState
                  icon={ShoppingCart}
                  title="لا توجد نتائج"
                  description="لا يوجد طلب يطابق البحث أو التصفية."
                />
              )
            }
            pagination={{
              page,
              pageSize,
              total: filtered.length,
              onPageChange: (p) => setPage(p),
              onPageSizeChange: (s) => {
                setPageSize(s);
                setPage(1);
              },
            }}
            ariaLabel="جدول الطلبات"
          />
        )}
      </div>

      {/* Order Details Modal */}
      <Modal
        isOpen={Boolean(viewOrder)}
        onClose={closeDetails}
        title={`تفاصيل الطلب: ${viewOrder?.order_number || ''}`}
        size="md"
        closeOnBackdrop={!isSaving}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="ghost" onClick={closeDetails} disabled={isSaving}>إغلاق</Button>
          </div>
        }
      >
        {viewOrder ? (
          <div className={styles.orderDetailsContent}>
            {detailsError ? (
              <div role="alert">
                <EmptyState
                  icon={AlertTriangle}
                  title="تعذّر تحميل تفاصيل الطلب"
                  description={describeApiError(detailsError)}
                  actionLabel="إعادة المحاولة"
                  onAction={() => setDetailsKey((key) => key + 1)}
                />
              </div>
            ) : null}

            {/* Order Information */}
            <div className={styles.orderInfoSection}>
              <h3 className={styles.sectionTitle}>معلومات الطلب</h3>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}>
                  <label>رقم الطلب</label>
                  <p><bdi dir="ltr">{viewOrder.order_number}</bdi></p>
                </div>
                <div className={styles.infoItem}>
                  <label>العميل</label>
                  <p><bdi>{viewOrder.customer || '—'}</bdi></p>
                </div>
                <div className={styles.infoItem}>
                  <label>البريد الإلكتروني</label>
                  <p><bdi dir="ltr">{viewOrder.email || '—'}</bdi></p>
                </div>
                <div className={styles.infoItem}>
                  <label>المتجر</label>
                  <p><bdi>{viewOrder.store || '—'}</bdi></p>
                </div>
                <div className={styles.infoItem}>
                  <label>تاريخ الطلب</label>
                  <p>{formatDate(viewOrder.date || viewOrder.created_at)}</p>
                </div>
                <div className={styles.infoItem}>
                  <label>طريقة الدفع</label>
                  <p>{viewOrder.payment_method_label || '—'}</p>
                </div>
                <div className={styles.infoItem}>
                  <label>الحالة</label>
                  <p><StatusBadge status={viewOrder.status} /></p>
                </div>
              </div>
            </div>

            {/* Change status: POST /api/admin/orders/{id}/status */}
            <form className={styles.orderInfoSection} onSubmit={handleSaveStatus} noValidate>
              <h3 className={styles.sectionTitle}>تغيير الحالة</h3>
              <SelectField
                label="حالة الطلب"
                options={STATUS_OPTIONS}
                value={nextStatus}
                onChange={(e) => {
                  setNextStatus(e.target.value);
                  setStatusError('');
                }}
                error={statusError}
                disabled={isSaving}
              />
              {nextStatus === 'cancelled' || nextStatus === 'returned' ? (
                <p className={styles.pageSubtitle}>
                  {`ستعود كميات منتجات هذا الطلب إلى المخزون عند حفظ حالة «${statusLabel({ status: nextStatus })}»`}
                </p>
              ) : null}
              <div className={styles.modalFooter}>
                <Button type="submit" icon={Save} loading={isSaving}>حفظ الحالة</Button>
              </div>
            </form>

            {/* Status timeline */}
            {timeline ? (
              <div className={styles.timelineSection}>
                <h3 className={styles.sectionTitle}>مراحل الطلب</h3>
                {timeline.note ? (
                  <div dir="auto" className={styles.timelineCancelledNote}>{timeline.note}</div>
                ) : null}
                <Timeline steps={timeline.steps} />
              </div>
            ) : null}

            {/* Shipping */}
            {shipping ? (
              <div className={styles.orderInfoSection}>
                <h3 className={styles.sectionTitle}>الشحن</h3>
                <div className={styles.infoGrid}>
                  <div className={styles.infoItem}>
                    <label>المستلم</label>
                    <p><bdi>{shipping.recipient_name || viewOrder.customer || '—'}</bdi></p>
                  </div>
                  <div className={styles.infoItem}>
                    <label>الهاتف</label>
                    <p><bdi dir="ltr">{shipping.recipient_phone || '—'}</bdi></p>
                  </div>
                  <div className={styles.infoItem}>
                    <label>العنوان</label>
                    <p>{shipping.country || shipping.city || shipping.street ? isolatedList([shipping.country, shipping.city, shipping.street], '، ') : '—'}</p>
                  </div>
                  <div className={styles.infoItem}>
                    <label>نوع الشحن</label>
                    <p>{shipping.shipping_type_label || '—'}</p>
                  </div>
                  <div className={styles.infoItem}>
                    <label>التغليف</label>
                    <p>{shipping.wrapping_type_label || '—'}</p>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Order Summary */}
            <div className={styles.orderSummarySection}>
              <h3 className={styles.sectionTitle}>ملخص الطلب</h3>
              <div className={styles.itemsTable}>
                <div className={styles.tableHeader}>
                  <span className={styles.colProduct}>المنتج</span>
                  <span className={styles.colQuantity}>الكمية</span>
                  <span className={styles.colPrice}>سعر القطعة</span>
                  <span className={styles.colTotal}>الإجمالي</span>
                </div>
                {detailsLoading && items.length === 0 ? (
                  <div className={styles.tableRow} role="status">جارٍ تحميل منتجات الطلب…</div>
                ) : null}
                {!detailsLoading && items.length === 0 ? (
                  <div className={styles.tableRow}>لا توجد منتجات في هذا الطلب</div>
                ) : null}
                {items.map((item, idx) => {
                  // `price` is the line total (product_carts.sum_price).
                  const lineTotal = Number(item.price || 0);
                  const quantity = Number(item.quantity || 0);
                  return (
                    <div key={`${item.product_id}-${idx}`} className={styles.tableRow}>
                      <span className={styles.colProduct}>{item.product_name ? <bdi>{item.product_name}</bdi> : 'منتج محذوف'}</span>
                      <span className={styles.colQuantity}>{toLatinNum(quantity)}</span>
                      <span className={styles.colPrice}>
                        {quantity > 0 ? formatCurrency(lineTotal / quantity) : '—'}
                      </span>
                      <span className={styles.colTotal}>{formatCurrency(lineTotal)}</span>
                    </div>
                  );
                })}
                {Number(viewOrder.discount) > 0 ? (
                  <div className={styles.totalRow}>
                    <span>الخصم:</span>
                    <span>{formatCurrency(viewOrder.discount)}</span>
                  </div>
                ) : null}
                <div className={styles.totalRow}>
                  <span>الإجمالي الكلي:</span>
                  <span>{formatCurrency(viewOrder.amount)}</span>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
