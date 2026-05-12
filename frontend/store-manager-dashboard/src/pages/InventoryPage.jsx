import { Package, AlertTriangle, XCircle, Plus } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import { toArabicNum } from '../utils/formatters.js';
import styles from './pages.module.css';

const alertRows = [
  {
    id: 'inv-1',
    name: 'مزهرية زجاج منفوخ',
    category: 'زجاج منفوخ',
    stock: 0,
    threshold: 5,
    status: 'نفد',
    statusVariant: 'danger',
  },
  {
    id: 'inv-2',
    name: 'طبق نحاس محفور',
    category: 'نحاسيات',
    stock: 3,
    threshold: 10,
    status: 'منخفض',
    statusVariant: 'warning',
  },
  {
    id: 'inv-3',
    name: 'مرآة موزاييك صغيرة',
    category: 'فسيفساء',
    stock: 4,
    threshold: 8,
    status: 'منخفض',
    statusVariant: 'warning',
  },
];

const movementRows = [
  {
    id: 'mov-1',
    date: '٠٣/٠٤/٢٠٢٦',
    product: 'طاولة موزاييك',
    type: 'خروج (بيع)',
    qty: '-١',
    actor: 'النظام',
  },
  {
    id: 'mov-2',
    date: '٠٢/٠٤/٢٠٢٦',
    product: 'صندوق صدف',
    type: 'دخول (تعبئة)',
    qty: '+٢٠',
    actor: 'محمد',
  },
  {
    id: 'mov-3',
    date: '٠١/٠٤/٢٠٢٦',
    product: 'وشاح بروكار',
    type: 'خروج (بيع)',
    qty: '-٣',
    actor: 'النظام',
  },
];

// B.3 — low-stock hierarchy renderers
function renderAlertNameCell(value, row) {
  if (row.stock === 0) {
    return (
      <span className={styles.criticalNameCell}>
        <AlertTriangle
          size={18}
          strokeWidth={1.8}
          className={styles.criticalIcon}
          aria-hidden="true"
        />
        {value}
      </span>
    );
  }
  return value;
}

function renderAlertStockCell(value, row) {
  let cls = '';
  if (row.stock === 0) cls = styles.qtyCritical;
  else if (row.stock < row.threshold) cls = styles.qtyLow;
  return <span className={cls}>{toArabicNum(value)}</span>;
}

function renderAlertThresholdCell(value) {
  return toArabicNum(value);
}

function renderAlertStatusCell(value, row) {
  return <Badge text={value} variant={row.statusVariant} />;
}

function renderAlertActionCell() {
  return (
    <Button variant="primary" size="sm" icon={Plus} onClick={() => {}}>
      طلب تعبئة
    </Button>
  );
}

const alertHeaders = [
  { key: 'name', label: 'المنتج', render: renderAlertNameCell },
  { key: 'category', label: 'التصنيف' },
  { key: 'stock', label: 'الكمية الحالية', render: renderAlertStockCell },
  { key: 'threshold', label: 'الحد الأدنى', render: renderAlertThresholdCell },
  { key: 'status', label: 'الحالة', render: renderAlertStatusCell },
  { key: 'action', label: 'إجراء', render: renderAlertActionCell },
];

const movementHeaders = [
  { key: 'date', label: 'التاريخ' },
  { key: 'product', label: 'المنتج' },
  { key: 'type', label: 'النوع' },
  { key: 'qty', label: 'الكمية' },
  { key: 'actor', label: 'بواسطة' },
];

export function InventoryPage() {
  const hasCritical = alertRows.some((r) => r.stock === 0);
  const alertCount = alertRows.length;

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <Package size={32} strokeWidth={2} />
        </div>
        <h1 className={styles.pageTitle}>إدارة المخزون</h1>
        {alertCount > 0 ? (
          <span
            className={styles.headerBadge}
            aria-label={`${alertCount} تنبيه مخزون`}
          >
            {toArabicNum(alertCount)}
          </span>
        ) : null}
      </header>

      <div className={styles.statRow}>
        <div className="stagger-1">
          <StatCard
            icon={Package}
            label="إجمالي المنتجات"
            value="١٥٤"
            color="blue"
            subtitle="في المخزن"
          />
        </div>
        <div className="stagger-2">
          <StatCard
            icon={AlertTriangle}
            label="مخزون منخفض"
            value="١٢"
            color="orange"
            subtitle="يحتاج تعبئة"
          />
        </div>
        <div className="stagger-3">
          <StatCard
            icon={XCircle}
            label="نفد المخزون"
            value="٥"
            color="red"
            subtitle="غير متوفر"
          />
        </div>
      </div>

      <section
        className={`${styles.sectionCard} ${
          hasCritical ? styles.criticalSection : ''
        } stagger-2`}
      >
        <h3 className={styles.cardTitle}>تنبيهات المخزون</h3>
        <DataTable headers={alertHeaders} rows={alertRows} />
      </section>

      <section className={`${styles.sectionCard} stagger-3`}>
        <h3 className={styles.cardTitle}>سجل حركة المخزون</h3>
        <DataTable headers={movementHeaders} rows={movementRows} />
      </section>
    </div>
  );
}

export default InventoryPage;
