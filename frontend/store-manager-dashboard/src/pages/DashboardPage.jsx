import { DollarSign, ShoppingCart, Package, Users, LayoutDashboard } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import MiniBar from '../components/ui/MiniBar.jsx';
import styles from './Dashboard.module.css';

const recentOrders = [
  {
    id: '#1084',
    orderNumber: '#1084',
    customer: 'أحمد الشامي',
    items: 'طاولة موزاييك × ١',
    amount: '١,٢٠٠ $',
    status: 'جديد',
    statusVariant: 'info',
    date: '٢٠٢٦/٠٤/٠٣',
  },
  {
    id: '#1083',
    orderNumber: '#1083',
    customer: 'سارة مولر',
    items: 'صندوق صدف × ٢',
    amount: '٨٠٠ $',
    status: 'قيد التجهيز',
    statusVariant: 'warning',
    date: '٢٠٢٦/٠٤/٠٢',
  },
  {
    id: '#1082',
    orderNumber: '#1082',
    customer: 'جون سميث',
    items: 'مزهرية زجاج × ١',
    amount: '٣٥٠ $',
    status: 'تم الشحن',
    statusVariant: 'success',
    date: '٢٠٢٦/٠٤/٠١',
  },
];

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

const topProducts = [
  { name: 'طاولة موزاييك دمشقية', sold: 48, pct: 90 },
  { name: 'صندوق خشب مطعّم بالصدف', sold: 35, pct: 70 },
  { name: 'مزهرية زجاج منفوخ', sold: 28, pct: 55 },
  { name: 'وشاح بروكار حريري', sold: 22, pct: 44 },
];

const weekDays = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
const weekData = [65, 45, 80, 55, 90, 70, 85];

export default function DashboardPage() {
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
          <StatCard icon={DollarSign} label="إجمالي المبيعات" value="٤٥,٢٣٠ $" color="green" subtitle="هذا الشهر" />
        </div>
        <div className="stagger-2">
          <StatCard icon={ShoppingCart} label="طلبات جديدة" value="٣٨" color="blue" subtitle="اليوم" />
        </div>
        <div className="stagger-3">
          <StatCard icon={Package} label="منتجات نشطة" value="١٥٤" color="gold" subtitle="إجمالي" />
        </div>
        <div className="stagger-4">
          <StatCard icon={Users} label="عملاء جدد" value="٢٧" color="orange" subtitle="هذا الأسبوع" />
        </div>
      </div>

      {/* الصف الثاني: المخطط والمنتجات */}
      <div className={styles.grid2}>

        {/* مخطط المبيعات - نسخة طبق الأصل من الأشهر */}
        <section className={`${styles.chartCard} stagger-2`}>
          <h3 className={styles.cardTitle}>المبيعات الأخيرة (آخر ٧ أيام)</h3>
          <div className={styles.barChart}>
            {weekData.map((h, i) => (
              <div key={i} className={styles.barCol}>
                <div
                  className={styles.bar}
                  style={{
                    height: `${h}%`, // هنا نطبق النسبة المئوية للارتفاع
                    animationDelay: `${i * 0.05}s`,
                  }}
                />
                <span className={styles.barLabel}>{weekDays[i]}</span>
              </div>
            ))}
          </div>
        </section>

        {/* قائمة المنتجات الأكثر مبيعاً */}
        <section className={`${styles.productListCard} stagger-3`}>
          <h3 className={styles.cardTitle}>المنتجات الأكثر مبيعاً</h3>
          <div className={styles.productList}>
            {topProducts.map((p, i) => (
              <div key={i} className={styles.productRow} style={{ animationDelay: `${i * 0.1}s` }}>
                <span className={styles.rank}>{i + 1}</span>
                <div className={styles.productInfo}>
                  <div className={styles.productName}>{p.name}</div>
                  <MiniBar percentage={p.pct} />
                </div>
                <span className={styles.soldCount}>{p.sold} قطعة</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* الصف الثالث: جدول الطلبات */}
      <section className={`${styles.tableCard} stagger-4`}>
        <h3 className={styles.cardTitle}>أحدث الطلبيات</h3>
        <DataTable headers={recentOrderHeaders} rows={recentOrders} />
      </section>
    </div>
  );
}
