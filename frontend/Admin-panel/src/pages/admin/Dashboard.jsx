import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, ClipboardCheck, LayoutDashboard, WalletCards } from 'lucide-react';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { describeApiError, fetchDashboard } from '../../api/adminApi.js';
import { formatCurrency, formatDate, formatNumber } from '../../utils/formatters.js';
import styles from './Dashboard.module.css';

const TASK_LABELS = {
  transfer_differences_awaiting_review: 'فروقات تحويلات تحتاج مراجعة',
  settlements_with_shortfalls: 'دفعات فروع فيها نقص مفتوح',
};

const METRIC_LABELS = {
  today_online_sales: 'مبيعات الأونلاين اليوم',
  today_branch_pos_sales: 'مبيعات الفروع اليوم',
  today_return_refunds: 'مبالغ الإرجاع المدفوعة اليوم',
  current_treasury_balance: 'أرصدة الخزائن الحالية',
  branch_receivables: 'مستحقات الفروع',
};

export default function DashboardPage({ onNavigate = () => {} }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboard({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setError(null);
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('AdminDashboardPage: failed to load dashboard', { status: loadError?.status, message: loadError?.message });
        setError(loadError);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  const tasks = (data?.tasks || []).filter((task) => task.count > 0);
  const metrics = data?.metrics || [];

  function openDestination(destination, options = {}) {
    if (destination) onNavigate(destination, options);
  }

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <span className={styles.headerIcon}><LayoutDashboard size={26} aria-hidden="true" /></span>
        <div>
          <h1 className={styles.pageTitle}>لوحة الإدارة</h1>
          <p className={styles.asOf}>{data?.business_date ? `ملخص ${formatDate(data.business_date)}` : 'المهام المفتوحة ومؤشرات المواقع'}</p>
        </div>
      </header>

      {error ? (
        <section className={styles.taskSection} role="alert">
          <EmptyState
            icon={AlertTriangle}
            title="تعذّر تحميل لوحة الإدارة"
            description={describeApiError(error)}
            actionLabel="إعادة المحاولة"
            onAction={() => { setLoading(true); setRevision((current) => current + 1); }}
          />
        </section>
      ) : (
        <>
          <section className={styles.taskSection} aria-labelledby="admin-dashboard-tasks" aria-busy={loading}>
            <header className={styles.sectionHeader}>
              <div><h2 id="admin-dashboard-tasks">تحتاج تدخلك</h2><p>افتح السجل لمراجعة الفرق واتخاذ الإجراء.</p></div>
              <ClipboardCheck size={22} aria-hidden="true" />
            </header>
            {loading && !data ? <p className={styles.emptyNote} role="status">جارٍ تحميل المهام...</p> : tasks.length ? (
              <div className={styles.taskGroups}>
                {tasks.map((task) => (
                  <section className={styles.taskGroup} key={task.key} data-testid={`dashboard-task-${task.key}`}>
                    <header className={styles.taskHeader}>
                      <h3>{TASK_LABELS[task.key] || task.key}</h3>
                      <span className={styles.taskCount}>{formatNumber(task.count)}</span>
                    </header>
                    {(task.items || []).length ? (
                      <ul className={styles.taskItems}>
                        {task.items.map((item) => (
                          <li key={`${task.key}:${item.id}`}>
                            <button
                              type="button"
                              className={styles.taskButton}
                              data-testid={`dashboard-task-item-${item.id}`}
                              onClick={() => openDestination(item.destination || task.destination, item.options)}
                            >
                              <span><strong>{item.reference}</strong><small>{item.label}</small></span>
                              <ArrowLeft size={16} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <button type="button" className={styles.taskButton} onClick={() => openDestination(task.destination, task.options)}>
                        <span>عرض قائمة المتابعة</span><ArrowLeft size={16} aria-hidden="true" />
                      </button>
                    )}
                  </section>
                ))}
              </div>
            ) : <p className={styles.emptyNote}>لا توجد فروقات مفتوحة تحتاج تدخلك الآن.</p>}
          </section>

          <section className={styles.taskSection} aria-labelledby="admin-dashboard-metrics" aria-busy={loading}>
            <header className={styles.sectionHeader}>
              <div><h2 id="admin-dashboard-metrics">مؤشرات اليوم</h2><p>افتح التقرير المرتبط بكل رقم.</p></div>
              <WalletCards size={22} aria-hidden="true" />
            </header>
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
                  <strong>{loading ? '…' : formatCurrency(metric.amount)}</strong>
                  <ArrowLeft size={16} aria-hidden="true" />
                </button>
              ))}
              {loading && !metrics.length ? <p className={styles.emptyNote} role="status">جارٍ تحميل المؤشرات...</p> : null}
            </div>
          </section>

          <section className={styles.taskSection} aria-labelledby="admin-dashboard-sites">
            <header className={styles.sectionHeader}>
              <div><h2 id="admin-dashboard-sites">المبيعات والخزائن حسب الموقع</h2><p>مبيعات الأونلاين منفصلة عن مبيعات نقاط البيع في الفروع.</p></div>
            </header>
            <div className={styles.siteTableWrap}>
              <table className={styles.siteTable}>
                <thead><tr><th scope="col">الموقع</th><th scope="col">المبيعات اليوم</th><th scope="col">الإرجاعات المدفوعة</th><th scope="col">الخزينة</th><th scope="col">المستحق</th></tr></thead>
                <tbody>
                  {(data?.sites || []).map((site) => (
                    <tr key={site.store_id} data-site-kind={site.kind}>
                      <th scope="row">{site.store_name}</th>
                      <td><button type="button" className={styles.siteMetric} onClick={() => openDestination('financial-reports', { tab: 'sales', filters: { date: data?.business_date, storeId: site.store_id } })}>{formatCurrency(site.sales_amount)}</button></td>
                      <td><button type="button" className={styles.siteMetric} onClick={() => openDestination('financial-reports', { tab: 'returns', filters: { date: data?.business_date, storeId: site.store_id } })}>{formatCurrency(site.refunds_amount)}</button></td>
                      <td><button type="button" className={styles.siteMetric} onClick={() => openDestination('financial-reports', { tab: 'treasury', filters: { date: data?.business_date, storeId: site.store_id } })}>{formatCurrency(site.treasury_balance)}</button></td>
                      <td><button type="button" className={styles.siteMetric} onClick={() => openDestination('financial-reports', { tab: 'settlements', filters: { date: data?.business_date, storeId: site.store_id } })}>{formatCurrency(site.receivable_amount)}</button></td>
                    </tr>
                  ))}
                  {!loading && !data?.sites?.length ? <tr><td colSpan="5">لا توجد مواقع مسجلة.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
