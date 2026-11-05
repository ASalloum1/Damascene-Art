import { useState, useMemo, useCallback } from 'react';
import {
  Eye,
  XCircle,
  FileText,
  Package,
  Truck,
  CheckCircle2,
  ShoppingCart,
  AlertTriangle,
} from 'lucide-react';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import FilterBar from '../components/ui/FilterBar.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import Modal from '../components/ui/Modal.jsx';
import Button from '../components/ui/Button.jsx';
import Timeline from '../components/ui/Timeline.jsx';
import { useToast } from '../components/ui/toastContext.js';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, toArabicNum } from '../utils/formatters.js';
import styles from './OrdersPage.module.css';

const STATUS_VARIANT = {
  'مكتمل':       'success',
  'قيد التجهيز': 'info',
  'تم الشحن':    'purple',
  'جديد':        'warning',
  'ملغي':        'danger',
  'مرتجع':       'default',
};

const PAGE_SIZE = 10;

// B.6 — Order status → timeline step index mapping
const STATUS_INDEX = {
  'جديد': 0,
  'قيد التجهيز': 1,
  'تم الشحن': 2,
  'مكتمل': 3,
  'ملغي': -1,
  'مرتجع': -1,
};

const TIMELINE_LABELS = ['جديد', 'قيد التجهيز', 'تم الشحن', 'مكتمل'];
const TIMELINE_ICONS = [FileText, Package, Truck, CheckCircle2];

// Compute counts per status
function countByStatus(orders, status) {
  if (status === 'الكل') return orders.length;
  return orders.filter((o) => o.status === status).length;
}

// Backend status codes → the Arabic labels this page filters and badges by.
const STATUS_LABEL = {
  new:        'جديد',
  processing: 'قيد التجهيز',
  shipped:    'تم الشحن',
  completed:  'مكتمل',
  cancelled:  'ملغي',
  returned:   'مرتجع',
};

function toOrderRow(order) {
  return {
    id: order.id,
    orderNumber: order.order_number,
    store: order.store,
    customer: order.customer || '—',
    email: order.email || '',
    productsCount: order.products_count,
    amount: order.amount,
    paymentMethod: order.payment_method_label,
    status: STATUS_LABEL[order.status] || order.status_label,
    // Backend code: new, processing, shipped, completed, cancelled, returned
    statusKey: order.status,
    date: order.date,
    // sum_price on the backend is the line total, not the unit price.
    items: (order.items || []).map((item) => ({
      productName: item.product_name,
      quantity: item.quantity,
      lineTotal: item.price,
    })),
  };
}

export default function OrdersPage() {
  const { showToast } = useToast();
  const { request } = useStoreManager();
  const { data, error, isLoading, refresh } = useStoreResource('orders');
  const orders = useMemo(() => (data?.orders || []).map(toOrderRow), [data]);

  const [activeTab, setActiveTab]       = useState(() => 'الكل');
  const [search, setSearch]             = useState(() => '');
  const [storeFilter, setStore]         = useState(() => '');
  const [paymentFilter, setPayment]     = useState(() => '');
  const [page, setPage]                 = useState(() => 1);
  const [pageSize, setPageSize]         = useState(() => PAGE_SIZE);
  const [viewOpen, setViewOpen]         = useState(false);
  const [viewOrder, setViewOrder]       = useState(null);

  const storeOptions = useMemo(() =>
    [...new Set(orders.map((o) => o.store).filter(Boolean))]
      .map((name) => ({ value: name, label: name })),
    [orders]
  );

  const TABS = useMemo(() => [
    { id: 'الكل',          label: 'الكل',          count: countByStatus(orders, 'الكل') },
    { id: 'جديد',          label: 'جديد',          count: countByStatus(orders, 'جديد') },
    { id: 'قيد التجهيز',   label: 'قيد التجهيز',   count: countByStatus(orders, 'قيد التجهيز') },
    { id: 'تم الشحن',      label: 'تم الشحن',      count: countByStatus(orders, 'تم الشحن') },
    { id: 'مكتمل',         label: 'مكتمل',         count: countByStatus(orders, 'مكتمل') },
    { id: 'ملغي',          label: 'ملغي',          count: countByStatus(orders, 'ملغي') },
    { id: 'مرتجع',         label: 'مرتجع',         count: countByStatus(orders, 'مرتجع') },
  ], [orders]);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      const matchTab     = activeTab === 'الكل' || o.status === activeTab;
      const matchSearch  = !search ||
        o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
        o.customer.toLowerCase().includes(search.toLowerCase());
      const matchStore   = !storeFilter || o.store === storeFilter;
      const matchPayment = !paymentFilter || o.paymentMethod === paymentFilter;
      return matchTab && matchSearch && matchStore && matchPayment;
    });
  }, [orders, activeTab, search, storeFilter, paymentFilter]);

  const pagedRows = useMemo(() =>
    filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  );

  const resetFilters = () => {
    setSearch('');
    setStore('');
    setPayment('');
    setPage(1);
  };

  const handleViewOrder = (order) => {
    setViewOrder(order);
    setViewOpen(true);
  };

  // POST /orders/{id}/status with `cancelled`; the backend puts the
  // cancelled items back in stock.
  const handleCancelOrder = useCallback(async (order) => {
    try {
      await request('updateOrderStatus', order.id, 'cancelled');
      showToast({ message: `تم إلغاء الطلب ${order.orderNumber}`, type: 'success' });
      refresh();
    } catch (err) {
      console.error('OrdersPage.handleCancelOrder: cancel failed', {
        orderId: order.id,
        status: err?.status,
        message: err?.message,
      });
      showToast({ message: `تعذّر إلغاء الطلب ${order.orderNumber}، حاول مرة أخرى`, type: 'error' });
    }
  }, [request, refresh, showToast]);

  const headers = useMemo(() => [
    { key: 'orderNumber', label: 'رقم الطلب' },
    { key: 'store',       label: 'المتجر' },
    {
      key: 'customer',
      label: 'العميل',
      render: (val, row) => (
        <div className={styles.customerCell} aria-label={`العميل: ${val}`}>
          <span className={styles.customerName}>{val}</span>
          <span className={styles.customerEmail}>{row.email}</span>
        </div>
      ),
    },
    {
      key: 'productsCount',
      label: 'المنتجات',
      render: (val) => `${toArabicNum(val)} منتج`,
    },
    {
      key: 'amount',
      label: 'المبلغ',
      sortable: true,
      render: (val) => formatCurrency(val),
    },
    { key: 'paymentMethod', label: 'طريقة الدفع' },
    {
      key: 'status',
      label: 'الحالة',
      render: (val) => (
        <Badge
          text={val}
          variant={STATUS_VARIANT[val] || 'default'}
          aria-label={`حالة الطلب: ${val}`}
        />
      ),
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
            {
              label: 'عرض التفاصيل',
              icon: Eye,
              onClick: () => handleViewOrder(row)
            },
            {
              label: 'إلغاء',
              icon: XCircle,
              danger: true,
              disabled: row.statusKey === 'cancelled' || row.statusKey === 'returned',
              onClick: () => handleCancelOrder(row),
            },
          ]}
        />
      ),
    },
  ], [handleCancelOrder]);

  return (
    <div className={`${styles.page} page-enter`} role="main" aria-labelledby="page-title">
      {/* Header */}
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <ShoppingCart size={32} strokeWidth={2} />
        </div>
        <div className={styles.headerTitleBlock}>
          <h1 id="page-title" className={styles.pageTitle}>إدارة الطلبات</h1>
          <p className={styles.pageSubtitle}>متابعة حالات الطلبات ومعالجتها من الاستلام حتى التسليم</p>
        </div>
      </header>

      {/* Status Tabs */}
      <div className={styles.tabsContainer} role="navigation" aria-label="تصفية حسب الحالة">
        <Tabs
          tabs={TABS}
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
            options: [
              { value: 'بطاقة ائتمان',   label: 'بطاقة ائتمان' },
              { value: 'دفع عند التسليم', label: 'دفع عند التسليم' },
              { value: 'تحويل بنكي',     label: 'تحويل بنكي' },
            ],
          },
        ]}
        onReset={resetFilters}
        activeCount={[search, storeFilter, paymentFilter].filter(Boolean).length}
      />

      {/* Table */}
      {error ? (
        <EmptyState
          icon={AlertTriangle}
          title="تعذّر تحميل الطلبات"
          description="تحقق من اتصالك بالخادم ثم حدّث الصفحة"
        />
      ) : null}
      <div className={styles.tableCard} hidden={Boolean(error)}>
        <DataTable
          headers={headers}
          rows={pagedRows}
          loading={isLoading}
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
      </div>

      {/* View Order Details Modal */}
      <Modal
        isOpen={viewOpen}
        onClose={() => setViewOpen(false)}
        title={`تفاصيل الطلب: ${viewOrder?.orderNumber}`}
        size="md"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="ghost" onClick={() => setViewOpen(false)}>إغلاق</Button>
          </div>
        }
      >
        <div className={styles.orderDetailsContent}>
          {/* Order Information */}
          <div className={styles.orderInfoSection}>
            <h3 className={styles.sectionTitle}>معلومات الطلب</h3>
            <div className={styles.infoGrid}>
              <div className={styles.infoItem}>
                <label>رقم الطلب</label>
                <p>{viewOrder?.orderNumber}</p>
              </div>
              <div className={styles.infoItem}>
                <label>العميل</label>
                <p>{viewOrder?.customer}</p>
              </div>
              <div className={styles.infoItem}>
                <label>البريد الإلكتروني</label>
                <p>{viewOrder?.email}</p>
              </div>
              <div className={styles.infoItem}>
                <label>المتجر</label>
                <p>{viewOrder?.store}</p>
              </div>
              <div className={styles.infoItem}>
                <label>تاريخ الطلب</label>
                <p>{formatDate(viewOrder?.date)}</p>
              </div>
              <div className={styles.infoItem}>
                <label>طريقة الدفع</label>
                <p>{viewOrder?.paymentMethod}</p>
              </div>
              <div className={styles.infoItem}>
                <label>الحالة</label>
                <p>
                  <Badge
                    text={viewOrder?.status}
                    variant={STATUS_VARIANT[viewOrder?.status] || 'default'}
                  />
                </p>
              </div>
            </div>
          </div>

          {/* B.6 — Order Status Timeline */}
          {viewOrder ? (() => {
            const currentIdx = STATUS_INDEX[viewOrder.status] ?? 0;
            const isCancelled = currentIdx === -1;
            const cancelLabel = viewOrder.status === 'ملغي' ? 'تم إلغاء الطلب' : 'تم إرجاع الطلب';
            const steps = TIMELINE_LABELS.map((label, i) => ({
              label,
              icon: TIMELINE_ICONS[i],
              done: !isCancelled && i < currentIdx,
              active: !isCancelled && i === currentIdx,
            }));
            return (
              <div className={styles.timelineSection}>
                <h3 className={styles.sectionTitle}>مراحل الطلب</h3>
                {isCancelled ? (
                  <div className={styles.timelineCancelledNote} role="status">{cancelLabel}</div>
                ) : null}
                <Timeline steps={steps} />
              </div>
            );
          })() : null}

          {/* Order Summary */}
          <div className={styles.orderSummarySection}>
            <h3 className={styles.sectionTitle}>ملخص الطلب</h3>
            <div className={styles.itemsTable}>
              <div className={styles.tableHeader}>
                <span className={styles.colProduct}>المنتج</span>
                <span className={styles.colQuantity}>الكمية</span>
                <span className={styles.colPrice}>السعر</span>
                <span className={styles.colTotal}>الإجمالي</span>
              </div>
              {(viewOrder?.items || []).map((item, idx) => (
                <div key={idx} className={styles.tableRow}>
                  <span className={styles.colProduct}>{item.productName}</span>
                  <span className={styles.colQuantity}>{toArabicNum(item.quantity)}</span>
                  <span className={styles.colPrice}>
                    {formatCurrency(item.quantity > 0 ? item.lineTotal / item.quantity : item.lineTotal)}
                  </span>
                  <span className={styles.colTotal}>{formatCurrency(item.lineTotal)}</span>
                </div>
              ))}
              <div className={styles.totalRow}>
                <span>الإجمالي الكلي:</span>
                <span>{formatCurrency(viewOrder?.amount)}</span>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
