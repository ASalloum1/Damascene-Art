import { lazy, Suspense, useEffect } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { fetchBranchSettlements, fetchFinancialReport, fetchStores, receiveBranchSettlement, releaseBranchSettlementShortfall } from '../../api/adminApi.js';
import styles from './HubTabs.module.css';

const FinancialReportsPage = lazy(() => import('./FinancialReports.jsx'));
const SalesReport = lazy(() => import('../../../../shared/reports/SalesReport.jsx'));
const Receivables = lazy(() => import('../../../../shared/reports/Receivables.jsx'));

const api = {
  report: ({ from, to, storeId, signal }) => fetchFinancialReport({ from, to, store_id: storeId ? Number(storeId) : undefined, signal }),
  stores: (signal) => fetchStores({ signal }).then(({ stores }) => stores.filter((store) => store.status === 'active')),
  settlements: (signal) => fetchBranchSettlements({ signal }),
  receive: receiveBranchSettlement,
  release: releaseBranchSettlementShortfall,
};

const TABS = [
  { id: 'sales', ar: 'المبيعات', en: 'Sales' },
  { id: 'treasury', ar: 'الخزينة', en: 'Treasury' },
  { id: 'settlements', ar: 'مستحقّات الفروع', en: 'Branch Dues' },
];

export default function AdminReportsHub({ onNavigate, navigationOptions = {}, onTabChange, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const role = 'admin';
  const incomingCountId = navigationOptions.countId || navigationOptions.filters?.countId || '';
  const incomingDate = navigationOptions.date || navigationOptions.filters?.date || '';
  const incomingFrom = navigationOptions.from || navigationOptions.filters?.from || '';
  const incomingTo = navigationOptions.to || navigationOptions.filters?.to || '';
  const incomingStoreId = navigationOptions.storeId || navigationOptions.filters?.storeId || '';
  const incomingSection = navigationOptions.section || '';
  const mergedFilters = {
    ...(navigationOptions.filters || {}),
    view: navigationOptions.view,
    ...(incomingDate ? { date: incomingDate } : {}),
    ...(incomingFrom ? { from: incomingFrom } : {}),
    ...(incomingTo ? { to: incomingTo } : {}),
    ...(incomingStoreId ? { storeId: incomingStoreId } : {}),
    ...(incomingCountId ? { countId: incomingCountId } : {}),
  };
  const activeTab = incomingSection === 'settlements' ? 'settlements' : incomingCountId && navigationOptions.tab !== 'settlements'
    ? 'treasury'
    : (TABS.some((item) => item.id === navigationOptions.tab) ? navigationOptions.tab : 'sales');

  useEffect(() => {
    if (incomingSection === 'settlements') {
      onFilterChange?.({ tab: 'settlements', section: undefined, countId: undefined, date: undefined, from: undefined, to: undefined });
    }
  }, [incomingSection, onFilterChange]);

  function handleOuterTabChange(tabId) {
    if (onFilterChange) {
      onFilterChange({
        tab: tabId,
        section: undefined,
        settlement: undefined,
        settlementId: undefined,
        event: undefined,
        ...(tabId === 'sales' && activeTab !== 'sales' ? { date: undefined, from: undefined, to: undefined } : {}),
        ...(tabId !== 'treasury' ? { countId: undefined } : {}),
      });
      return;
    }
    onTabChange?.(tabId);
  }

  const fallback = (
    <div role="status">{english ? 'Loading section…' : 'جارٍ تحميل القسم…'}</div>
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
              onClick={() => handleOuterTabChange(tab.id)}
            >
              {english ? tab.en : tab.ar}
            </button>
          );
        })}
      </div>

      <Suspense fallback={fallback}>
        {activeTab === 'settlements' ? (
          <Receivables role={role} english={english} api={api} notify={showToast}
            navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : activeTab === 'sales' ? (
          <SalesReport role={role} english={english} api={api} filters={mergedFilters} section={incomingSection} onFilterChange={onFilterChange} />
        ) : (
          <FinancialReportsPage
            embedded
            onNavigate={onNavigate}
            onFilterChange={onFilterChange}
            navigationOptions={{
              ...navigationOptions,
              tab: activeTab,
              section: 'treasury',
              filters: mergedFilters,
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
