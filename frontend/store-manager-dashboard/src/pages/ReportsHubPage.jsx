import { lazy, Suspense } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const FinancialReportsPage = lazy(() => import('./FinancialReportsPage.jsx'));
const BranchSettlementsPage = lazy(() => import('./BranchSettlementsPage.jsx'));

export default function ReportsHubPage({ onNavigate, navigationOptions = {}, onTabChange, onFilterChange }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const isOnlineManager = user?.role === 'online-manager';

  const tabs = [
    { id: 'sales', ar: 'المبيعات', en: 'Sales' },
    { id: 'treasury', ar: 'الخزينة', en: 'Treasury' },
    {
      id: 'settlements',
      ar: isOnlineManager ? 'مستحقّات الفروع' : 'مستحقّات الأونلاين',
      en: isOnlineManager ? 'Branch Dues' : 'Online Receivables',
    },
  ];

  const incomingCountId = navigationOptions.countId || navigationOptions.filters?.countId || '';
  const incomingDate = navigationOptions.date || navigationOptions.filters?.date || '';
  const incomingFrom = navigationOptions.from || navigationOptions.filters?.from || '';
  const incomingTo = navigationOptions.to || navigationOptions.filters?.to || '';
  const incomingStoreId = navigationOptions.storeId || navigationOptions.filters?.storeId || '';
  const incomingSection = navigationOptions.section || '';
  const mergedFilters = {
    ...(navigationOptions.filters || {}),
    ...(incomingDate ? { date: incomingDate } : {}),
    ...(incomingFrom ? { from: incomingFrom } : {}),
    ...(incomingTo ? { to: incomingTo } : {}),
    ...(incomingStoreId ? { storeId: incomingStoreId } : {}),
    ...(incomingCountId ? { countId: incomingCountId } : {}),
  };

  const activeTab = incomingSection === 'settlements' ? 'settlements' : incomingCountId && navigationOptions.tab !== 'settlements'
    ? 'treasury'
    : (tabs.some((item) => item.id === navigationOptions.tab) ? navigationOptions.tab : 'sales');

  function handleOuterTabChange(tabId) {
    if (onFilterChange) {
      onFilterChange({
        tab: tabId,
        section: undefined,
        ...(tabId !== 'treasury' ? { countId: undefined } : {}),
      });
      return;
    }
    onTabChange?.(tabId);
  }

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <div className={styles.hub}>
      <div className={styles.tabBar} role="tablist" aria-label={english ? 'Reports sections' : 'أقسام التقارير والإحصائيات'}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`${styles.tabBtn} ${selected ? styles.tabActive : ''}`}
              onClick={() => handleOuterTabChange(tab.id)}
            >
              {english ? tab.en : tab.ar}
            </button>
          );
        })}
      </div>

      <Suspense fallback={fallback}>
        {activeTab === 'settlements' && incomingSection !== 'settlements' ? (
          <BranchSettlementsPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <FinancialReportsPage
            embedded
            onNavigate={onNavigate}
            onFilterChange={onFilterChange}
            navigationOptions={{
              ...navigationOptions,
              tab: activeTab,
              section: activeTab === 'treasury' ? 'treasury' : (incomingSection || activeTab),
              filters: mergedFilters,
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
