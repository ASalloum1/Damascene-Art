import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const FinancialReportsPage = lazy(() => import('./FinancialReports.jsx'));
const BranchSettlementsPage = lazy(() => import('./BranchSettlements.jsx'));

const TABS = [
  { id: 'sales', ar: 'المبيعات', en: 'Sales' },
  { id: 'treasury', ar: 'الخزينة', en: 'Treasury' },
  { id: 'settlements', ar: 'مستحقّات الفروع', en: 'Branch Dues' },
];

export default function AdminReportsHub({ onNavigate, navigationOptions = {}, onTabChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : 'sales';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <div className={styles.hub}>
      <div className={styles.tabBar} role="tablist" aria-label={english ? 'Report sections' : 'أقسام التقارير والإحصائيات'}>
        {TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`${styles.tabBtn} ${selected ? styles.tabActive : ''}`}
              onClick={() => onTabChange?.(tab.id)}
            >
              {english ? tab.en : tab.ar}
            </button>
          );
        })}
      </div>

      <Suspense fallback={fallback}>
        {activeTab === 'settlements' ? (
          <BranchSettlementsPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <FinancialReportsPage
            onNavigate={onNavigate}
            navigationOptions={{ ...navigationOptions, section: activeTab }}
          />
        )}
      </Suspense>
    </div>
  );
}
