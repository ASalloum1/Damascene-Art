import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const FinancialReportsPage = lazy(() => import('./FinancialReports.jsx'));
const BranchSettlementsPage = lazy(() => import('./BranchSettlements.jsx'));

const TABS = [
  { id: 'sales', ar: 'التقارير المالية', en: 'Financial Reports' },
  { id: 'treasury', ar: 'الخزينة', en: 'Treasury' },
  { id: 'settlements', ar: 'مستحقّات الفروع', en: 'Branch Dues' },
];

export default function AdminReportsHub({ onNavigate, navigationOptions = {}, onTabChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const incomingCountId = navigationOptions.countId || navigationOptions.filters?.countId || '';
  const mergedFilters = {
    ...(navigationOptions.filters || {}),
    ...(navigationOptions.date ? { date: navigationOptions.date } : {}),
    ...(navigationOptions.storeId ? { storeId: navigationOptions.storeId } : {}),
    ...(incomingCountId ? { countId: incomingCountId } : {}),
  };
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : (incomingCountId ? 'treasury' : 'sales');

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
            key={incomingCountId ? `count-${incomingCountId}` : activeTab}
            onNavigate={onNavigate}
            navigationOptions={{
              ...navigationOptions,
              tab: activeTab,
              section: activeTab,
              filters: mergedFilters,
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
