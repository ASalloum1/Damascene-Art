import { useEffect, useState } from 'react';
import {
  DollarSign,
  ShoppingCart,
  Users,
  Package,
  Award,
  Clock,
  ArrowLeft,
  LayoutDashboard,
  AlertTriangle,
} from 'lucide-react';
import StatCard from '../../components/ui/StatCard.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Badge from '../../components/ui/Badge.jsx';
import MiniBar from '../../components/ui/MiniBar.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import BarChartWrapper from '../../components/charts/BarChartWrapper.jsx';
import PieChartWrapper from '../../components/charts/PieChartWrapper.jsx';
import { describeApiError, fetchAnalytics, fetchDashboard } from '../../api/adminApi.js';
import { formatCurrency, formatDate, formatNumber, toArabicNum } from '../../utils/formatters.js';
import { COLORS } from '../../constants/colors.js';
import styles from './Dashboard.module.css';

// Keyed by the backend's normalized order status (ApiPresenter::normalizeOrderStatus).
const ORDER_STATUS_VARIANT = {
  completed:  'success',
  processing: 'info',
  shipped:    'purple',
  new:        'warning',
  cancelled:  'danger',
  returned:   'default',
};

const ORDER_STATUS_COLOR = {
  completed:  COLORS.green,
  processing: COLORS.blue,
  shipped:    COLORS.gold,
  new:        COLORS.purple,
  cancelled:  COLORS.red,
  returned:   COLORS.orange,
};

// Actions written by BackofficeService::recentActivities().
const ACTIVITY_ACTION_VARIANT = {
  'إنشاء مستخدم': 'info',
  'إنشاء طلب':    'success',
  'رسالة جديدة':  'warning',
};

const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

const recentOrderHeaders = [
  { key: 'orderNumber', label: 'معرف الطلبية' },
  { key: 'store',       label: 'رواق المتجر' },
  { key: 'customer',    label: 'المقتني' },
  {
    key: 'productsCount',
    label: 'المقتنيات',
    render: (val) => `${toArabicNum(val)} مقتنى`,
  },
  {
    key: 'amount',
    label: 'القيمة الإجمالية',
    render: (val) => formatCurrency(val),
  },
  {
    key: 'status',
    label: 'مسار الطلب',
    render: (val, row) => (
      <Badge text={val} variant={ORDER_STATUS_VARIANT[row.statusKey] || 'default'} />
    ),
  },
  {
    key: 'date',
    label: 'تاريخ الاقتناء',
    render: (val) => formatDate(val),
  },
];

const NOOP = () => {};

// "2026-11" → "نوفمبر"
function monthName(month) {
  const index = Number(String(month || '').split('-')[1]) - 1;
  return MONTHS_AR[index] || month || '';
}

function formatAxisValue(value) {
  return value >= 1000 ? `${Math.round(value / 1000)}k` : `${Math.round(value)}`;
}

/** GET /api/admin/dashboard + GET /api/admin/analytics → what the page renders. */
function toViewModel(dashboard, analytics) {
  const topProducts = (dashboard?.top_products || []).filter((p) => Number(p.sold_count) > 0);
  const maxSold = Math.max(1, ...topProducts.map((p) => Number(p.sold_count)));

  return {
    summary: {
      totalSales: Number(dashboard?.summary?.total_sales || 0),
      newOrdersToday: Number(dashboard?.summary?.new_orders_today || 0),
      newCustomers: Number(dashboard?.summary?.new_customers || 0),
      activeProducts: Number(dashboard?.summary?.active_products || 0),
    },
    monthlyRevenue: (analytics?.monthly_revenue || []).map((item) => ({
      name: monthName(item.month),
      value: Number(item.total || 0),
    })),
    topProducts: topProducts.map((p) => ({
      id: p.id,
      name: p.name,
      sold: Number(p.sold_count),
      percentage: Math.round((Number(p.sold_count) / maxSold) * 100),
    })),
    ordersByStatus: (analytics?.orders_by_status || []).map((item) => ({
      name: item.status_label,
      value: Number(item.count || 0),
      color: ORDER_STATUS_COLOR[item.status],
    })),
    activities: (analytics?.recent_activities || []).map((activity, index) => ({
      id: `${activity.time}-${index}`,
      action: activity.action,
      user: activity.user || '—',
      details: activity.details || '',
    })),
    recentOrders: (dashboard?.recent_orders || []).slice(0, 5).map((order) => ({
      id: order.id,
      orderNumber: order.order_number,
      store: order.store || '—',
      customer: order.customer || '—',
      productsCount: Number(order.products_count || 0),
      amount: Number(order.amount || 0),
      status: order.status_label,
      statusKey: order.status,
      date: order.date,
    })),
  };
}

export default function DashboardPage({ onNavigate = NOOP }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    Promise.all([fetchDashboard(options), fetchAnalytics(options)])
      .then(([dashboard, analytics]) => {
        setData(toViewModel(dashboard, analytics));
        setError(null);
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('DashboardPage: loading dashboard data failed', loadError);
        setError(loadError);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadKey((key) => key + 1);
  }

  const handleOpenAllOrders = () => onNavigate('orders');
  const handleOpenAllOrdersKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleOpenAllOrders();
    }
  };

  const summary = data?.summary;
  const statValue = (format, value) => (summary ? format(value) : '…');

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <LayoutDashboard size={32} strokeWidth={2} />
        </div>
        <h1 className={styles.pageTitle}>لوحة التحكم</h1>
      </header>

      {error ? (
        <section className={styles.tableCard} role="alert">
          <EmptyState
            icon={AlertTriangle}
            title="تعذّر تحميل بيانات لوحة التحكم"
            description={describeApiError(error)}
            actionLabel="إعادة المحاولة"
            onAction={handleRetry}
          />
        </section>
      ) : (
        <>
          {/* Top Stats Row */}
          <section className={styles.statsRow} aria-label="إحصائيات عامة" aria-busy={loading}>
            <div className="stagger-1">
              <StatCard
                icon={DollarSign}
                label="إجمالي المبيعات"
                value={statValue(formatCurrency, summary?.totalSales)}
                color="green"
                subtitle="كل الطلبات منذ الإطلاق"
              />
            </div>
            <div className="stagger-2">
              <StatCard
                icon={ShoppingCart}
                label="طلبات اليوم"
                value={statValue(formatNumber, summary?.newOrdersToday)}
                color="blue"
                subtitle="طلبات أُرسلت اليوم"
              />
            </div>
            <div className="stagger-3">
              <StatCard
                icon={Users}
                label="عملاء جدد"
                value={statValue(formatNumber, summary?.newCustomers)}
                color="gold"
                subtitle="خلال آخر ٧ أيام"
              />
            </div>
            <div className="stagger-4">
              <StatCard
                icon={Package}
                label="المنتجات النشطة"
                value={statValue(formatNumber, summary?.activeProducts)}
                color="orange"
                subtitle="معروضة للبيع الآن"
              />
            </div>
          </section>

          {/* Row 2: Revenue Chart + Top Products */}
          <div className={styles.row2}>
            <section className={styles.chartCard} aria-label="بيان العوائد">
              <BarChartWrapper
                data={data?.monthlyRevenue || []}
                xKey="name"
                yKey="value"
                color={COLORS.gold}
                title="بيان العوائد الشهري"
                height={280}
                formatValue={formatAxisValue}
              />
            </section>

            <section className={styles.topProductsCard} aria-label="المقتنيات الأكثر تفضيلاً">
              <header className={styles.cardHeader}>
                <Award size={18} strokeWidth={1.8} className={styles.cardHeaderIcon} aria-hidden="true" />
                <h3 className={styles.cardTitle}>المقتنيات الأكثر تفضيلاً</h3>
              </header>
              <div className={styles.productsList}>
                {data && data.topProducts.length === 0 ? (
                  <p className={styles.emptyNote}>لم يُبع أي منتج بعد</p>
                ) : null}
                {(data?.topProducts || []).map((product, index) => (
                  <div key={product.id} className={styles.productItem}>
                    <span className={styles.productRank}>{toArabicNum(index + 1)}</span>
                    <div className={styles.productBarWrapper}>
                      <MiniBar
                        label={product.name}
                        value={`${toArabicNum(product.sold)} عملية اقتناء`}
                        percentage={product.percentage}
                        color={COLORS.gold}
                        height={6}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Row 3: Orders by Status + Recent Activities */}
          <div className={styles.row3}>
            <section className={styles.pieCard} aria-label="توزع الطلبيات">
              {data && data.ordersByStatus.length === 0 ? (
                <>
                  <h3 className={styles.cardTitle}>توزع الطلبيات حسب المسار</h3>
                  <p className={styles.emptyNote}>لا توجد طلبات بعد</p>
                </>
              ) : (
                <PieChartWrapper
                  data={data?.ordersByStatus || []}
                  title="توزع الطلبيات حسب المسار"
                  height={280}
                  donut
                />
              )}
            </section>

            <section className={styles.activitiesCard} aria-label="سجل النشاطات">
              <header className={styles.cardHeader}>
                <Clock size={18} strokeWidth={1.8} className={styles.cardHeaderIcon} aria-hidden="true" />
                <h3 className={styles.cardTitle}>سجل النشاطات الأخير</h3>
              </header>
              <div className={styles.activitiesList}>
                {data && data.activities.length === 0 ? (
                  <p className={styles.emptyNote}>لا يوجد نشاط بعد</p>
                ) : null}
                {(data?.activities || []).map((activity) => (
                  <div key={activity.id} className={styles.activityItem}>
                    <div className={styles.activityMeta}>
                      <Badge
                        text={activity.action}
                        variant={ACTIVITY_ACTION_VARIANT[activity.action] || 'default'}
                        size="sm"
                      />
                      <span className={styles.activityUser}>{activity.user}</span>
                    </div>
                    <p className={styles.activityDetails}>{activity.details}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Row 4: Recent Orders Table */}
          <section className={styles.tableCard} aria-label="أحدث الطلبيات">
            <header className={styles.tableCardHeader}>
              <div className={styles.cardHeader}>
                <ShoppingCart size={18} strokeWidth={1.8} className={styles.cardHeaderIcon} aria-hidden="true" />
                <h3 className={styles.cardTitle}>أحدث الطلبيات</h3>
              </div>
              <div
                className={styles.viewAllLink}
                role="button"
                tabIndex={0}
                onClick={handleOpenAllOrders}
                onKeyDown={handleOpenAllOrdersKeyDown}
              >
                <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>عرض كافة الطلبيات</span>
              </div>
            </header>
            <DataTable
              headers={recentOrderHeaders}
              rows={data?.recentOrders || []}
              loading={loading}
              emptyState={<EmptyState icon={ShoppingCart} title="لا توجد طلبات بعد" />}
            />
          </section>
        </>
      )}
    </div>
  );
}
