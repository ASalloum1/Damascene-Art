import { DollarSign, ShoppingCart, Package, Users, LayoutDashboard, AlertTriangle } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import MiniBar from '../components/ui/MiniBar.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, formatNumber, toArabicNum } from '../utils/formatters.js';
import styles from './Dashboard.module.css';

const ORDER_STATUS = {
  new:        { label: 'جديد',         variant: 'info' },
  processing: { label: 'قيد التجهيز',  variant: 'warning' },
  shipped:    { label: 'تم الشحن',     variant: 'success' },
  completed:  { label: 'مكتمل',        variant: 'success' },
  cancelled:  { label: 'ملغي',         variant: 'danger' },
  returned:   { label: 'مرتجع',        variant: 'default' },
};

const recentOrderHeaders = [
  { key: 'orderNumber', label: 'رقم الطلب' },
  { key: 'customer', label: 'العميل' },
  { key: 'items', label: 'المنتجات' },
  { key: 'amount', label: 'المبلغ' },
  {
    key: 'status',
    label: 'الحالة',
    render: (val, row) => <Badge text={val} variant={row.statusVariant} />,
  },
  { key: 'date', label: 'التاريخ' },
];

const weekdayFormat = new Intl.DateTimeFormat('ar', { weekday: 'short' });

function toRecentOrderRow(order) {
  const status = ORDER_STATUS[order.status] || { label: order.status_label, variant: 'default' };
  return {
    id: order.id,
    orderNumber: order.order_number,
    customer: order.customer || '—',
    items: (order.items || [])
      .map((item) => `${item.product_name} × ${toArabicNum(item.quantity)}`)
      .join('، ') || '—',
    amount: formatCurrency(order.amount),
    status: status.label,
    statusVariant: status.variant,
    date: formatDate(order.date),
  };
}

export default function DashboardPage() {
  const { data, error, isLoading } = useStoreResource('dashboard');

  const summary = data?.summary || {};
  const sales = data?.sales_last_7_days || [];
  const maxSale = Math.max(0, ...sales.map((d) => d.total));
  const topProducts = data?.top_products || [];
  const maxSold = Math.max(0, ...topProducts.map((p) => p.sold_count));
  const recentOrders = (data?.recent_orders || []).map(toRecentOrderRow);
  const statValue = (val, format = formatNumber) => (isLoading ? '…' : format(val ?? 0));

  if (error) {
    return (
      <div className={`${styles.page} page-enter`}>
        <EmptyState
          icon={AlertTriangle}
          title="تعذّر تحميل لوحة التحكم"
          description="تحقق من اتصالك بالخادم ثم حدّث الصفحة"
        />
      </div>
    );
  }

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <LayoutDashboard size={32} strokeWidth={2} />
        </div>
        <h1 className={styles.pageTitle}>لوحة التحكم</h1>
      </header>

      {/* الصف الأول: بطاقات الإحصائيات */}
      <div className={styles.statsRow}>
        <div className="stagger-1">
          <StatCard icon={DollarSign} label="إجمالي المبيعات" value={statValue(summary.total_sales, formatCurrency)} color="green" subtitle="الإجمالي" />
        </div>
        <div className="stagger-2">
          <StatCard icon={ShoppingCart} label="طلبات جديدة" value={statValue(summary.new_orders_today)} color="blue" subtitle="اليوم" />
        </div>
        <div className="stagger-3">
          <StatCard icon={Package} label="منتجات نشطة" value={statValue(summary.active_products)} color="gold" subtitle="إجمالي" />
        </div>
        <div className="stagger-4">
          <StatCard icon={Users} label="عملاء جدد" value={statValue(summary.new_customers)} color="orange" subtitle="هذا الأسبوع" />
        </div>
      </div>

      {/* الصف الثاني: المخطط والمنتجات */}
      <div className={styles.grid2}>

        {/* مخطط المبيعات - نسخة طبق الأصل من الأشهر */}
        <section className={`${styles.chartCard} stagger-2`}>
          <h3 className={styles.cardTitle}>المبيعات الأخيرة (آخر ٧ أيام)</h3>
          <div className={styles.barChart}>
            {sales.map((day, i) => (
              <div key={day.date} className={styles.barCol} title={formatCurrency(day.total)}>
                <div
                  className={styles.bar}
                  style={{
                    height: `${maxSale > 0 ? (day.total / maxSale) * 100 : 0}%`,
                    animationDelay: `${i * 0.05}s`,
                  }}
                />
                <span className={styles.barLabel}>{weekdayFormat.format(new Date(`${day.date}T00:00:00`))}</span>
              </div>
            ))}
          </div>
        </section>

        {/* قائمة المنتجات الأكثر مبيعاً */}
        <section className={`${styles.productListCard} stagger-3`}>
          <h3 className={styles.cardTitle}>المنتجات الأكثر مبيعاً</h3>
          <div className={styles.productList}>
            {topProducts.map((p, i) => (
              <div key={p.id} className={styles.productRow} style={{ animationDelay: `${i * 0.1}s` }}>
                <span className={styles.rank}>{toArabicNum(i + 1)}</span>
                <div className={styles.productInfo}>
                  <div className={styles.productName}>{p.name}</div>
                  <MiniBar percentage={maxSold > 0 ? (p.sold_count / maxSold) * 100 : 0} />
                </div>
                <span className={styles.soldCount}>{toArabicNum(p.sold_count)} قطعة</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* الصف الثالث: جدول الطلبات */}
      <section className={`${styles.tableCard} stagger-4`}>
        <h3 className={styles.cardTitle}>أحدث الطلبيات</h3>
        <DataTable headers={recentOrderHeaders} rows={recentOrders} loading={isLoading} />
      </section>
    </div>
  );
}
