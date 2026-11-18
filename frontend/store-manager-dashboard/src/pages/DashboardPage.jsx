import { AlertTriangle, ArrowLeft, ClipboardCheck, LayoutDashboard, PackageCheck, ReceiptText, WalletCards } from 'lucide-react';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';
import styles from './Dashboard.module.css';

const TASK_LABELS = {
  outgoing_transfers_awaiting_dispatch: 'تحويلات تنتظر تأكيد الإرسال',
  branch_settlements_awaiting_receipt: 'دفعات تنتظر الاستلام',
  order_allocations_awaiting_handoff: 'حصص تنتظر التسليم للأونلاين',
  incoming_allocations_awaiting_receipt: 'حصص تنتظر العدّ والاستلام',
  orders_ready_to_ship: 'طلبات جاهزة للشحن',
};

const METRIC_LABELS = {
  today_pos_sales: 'مبيعات نقاط البيع اليوم',
  today_online_sales: 'مبيعات الأونلاين اليوم',
  today_branch_pos_sales: 'مبيعات الفروع اليوم',
  today_return_refunds: 'مبالغ الإرجاع المدفوعة اليوم',
  current_treasury_balance: 'رصيد الخزينة الحالي',
  branch_receivable: 'مستحق الفرع',
  branch_receivables: 'مستحقات الفروع',
};

const TASK_ICONS = {
  outgoing_transfers_awaiting_dispatch: PackageCheck,
  branch_settlements_awaiting_receipt: ReceiptText,
  order_allocations_awaiting_handoff: ClipboardCheck,
  incoming_allocations_awaiting_receipt: PackageCheck,
  orders_ready_to_ship: ClipboardCheck,
};

export default function DashboardPage({ onNavigate = () => {} }) {
  const { user } = useAuth();
  const { data, error, isLoading } = useStoreResource('dashboard');
  const tasks = (data?.tasks || []).filter((task) => task.count > 0);
  const metrics = data?.metrics || [];
  const isOnlineManager = user?.role === 'online-manager';

  function openDestination(destination, options = {}) {
    if (destination) onNavigate(destination, options);
  }

  if (error) {
    return (
      <div className={`${styles.page} page-enter`}>
        <EmptyState icon={AlertTriangle} title="تعذّر تحميل لوحة العمل" description="تحقق من الاتصال بالخادم ثم حدّث الصفحة" />
      </div>
    );
  }

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <span className={styles.headerIcon}><LayoutDashboard size={26} aria-hidden="true" /></span>
        <div>
          <h1 className={styles.pageTitle}>{isOnlineManager ? 'لوحة الأونلاين' : 'لوحة الفرع'}</h1>
          <p className={styles.asOf}>{data?.business_date ? `ملخص ${formatDate(data.business_date)}` : 'مهام اليوم ومؤشرات العمل'}</p>
        </div>
      </header>

      <section className={styles.workSection} aria-labelledby="dashboard-tasks-heading" aria-busy={isLoading}>
        <div className={styles.sectionHeader}>
          <div><h2 id="dashboard-tasks-heading">تحتاج إجراءً</h2><p>افتح المهمة للانتقال إلى سجلّها ومتابعة الإجراء.</p></div>
          <ClipboardCheck size={22} aria-hidden="true" />
        </div>
        {isLoading && !data ? <p className={styles.state} role="status">جارٍ تحميل المهام...</p> : tasks.length ? (
          <div className={styles.taskGroups}>
            {tasks.map((task) => {
              const Icon = TASK_ICONS[task.key] || ClipboardCheck;
              const items = task.items || [];
              return (
                <section className={styles.taskGroup} key={task.key} data-testid={`dashboard-task-${task.key}`}>
                  <header className={styles.taskHeader}>
                    <span className={styles.taskIcon}><Icon size={18} aria-hidden="true" /></span>
                    <h3>{TASK_LABELS[task.key] || task.key}</h3>
                    <span className={styles.taskCount}>{formatNumber(task.count)}</span>
                  </header>
                  {items.length ? (
                    <ul className={styles.taskItems}>
                      {items.map((item) => (
                        <li key={`${task.key}:${item.id}`}>
                          <button
                            type="button"
                            className={styles.taskButton}
                            data-testid={`dashboard-task-item-${item.id}`}
                            onClick={() => openDestination(item.destination || task.destination, item.options)}
                          >
                            <span><strong>{item.reference}</strong>{item.label && item.label !== item.reference ? <small>{item.label}</small> : null}</span>
                            <ArrowLeft size={16} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <button type="button" className={styles.taskButton} onClick={() => openDestination(task.destination, task.options)}>
                      <span>عرض قائمة المهام</span><ArrowLeft size={16} aria-hidden="true" />
                    </button>
                  )}
                </section>
              );
            })}
          </div>
        ) : <p className={styles.state}>لا توجد مهام مفتوحة الآن.</p>}
      </section>

      <section className={styles.workSection} aria-labelledby="dashboard-metrics-heading" aria-busy={isLoading}>
        <div className={styles.sectionHeader}>
          <div><h2 id="dashboard-metrics-heading">مؤشرات اليوم</h2><p>كل رقم يفتح التقرير المرتبط به.</p></div>
          <WalletCards size={22} aria-hidden="true" />
        </div>
        <div className={styles.metricList}>
          {metrics.map((metric) => (
            <button
              type="button"
              className={styles.metricButton}
              key={metric.key}
              data-testid={`dashboard-metric-${metric.key}`}
              onClick={() => openDestination(metric.destination, metric.options)}
            >
              <span>{METRIC_LABELS[metric.key] || metric.key}</span>
              <strong>{isLoading ? '…' : formatCurrency(metric.amount)}</strong>
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
          ))}
          {isLoading && !metrics.length ? <p className={styles.state} role="status">جارٍ تحميل المؤشرات...</p> : null}
        </div>
      </section>
    </div>
  );
}
