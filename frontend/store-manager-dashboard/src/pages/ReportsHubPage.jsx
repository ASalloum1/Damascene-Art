import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import ReportTabs from '../../../shared/reports/ReportTabs.jsx';
import styles from './HubTabs.module.css';
import PageHead from '../../../shared/staffShell/PageHead.jsx';

const FinancialReportsPage = lazy(() => import('./FinancialReportsPage.jsx'));
const SalesReport = lazy(() => import('../../../shared/reports/SalesReport.jsx'));
const Receivables = lazy(() => import('../../../shared/reports/Receivables.jsx'));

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

  const { showToast } = useToast();
  const { request } = useStoreManager();
  const role = isOnlineManager ? 'online' : 'branch';
  const api = useMemo(() => ({
    report: ({ from, to, signal }) => request('financialReport', { from, to }, signal),
    settlements: (signal) => request('settlements', signal),
    send: (body) => request('sendSettlement', body),
    receive: (id, body) => request('receiveSettlement', id, body),
  }), [request]);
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
        open: undefined,
        settlement: undefined,
        settlementId: undefined,
        event: undefined,
        lane: undefined,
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
      <PageHead help={role === 'online'
        ? (english
          ? 'Online store sales only, with its treasury and the branches’ dues, for one day or a period. The entries themselves are in the Daily Log.'
          : 'مبيعات المتجر الإلكتروني فقط، مع خزينته ومستحقّات الفروع، ليوم واحد أو لفترة. الحركات نفسها في «السجل اليومي».')
        : (english
          ? 'Your branch’s in-store sales, its treasury and its dues, for one day or a period. The entries themselves are in the Daily Log.'
          : 'مبيعات فرعك الحضورية، مع خزينته ومستحقّاته، ليوم واحد أو لفترة. الحركات نفسها في «السجل اليومي».')} />
      <ReportTabs tabs={tabs} active={activeTab} onSelect={handleOuterTabChange} english={english}>
        <Suspense fallback={fallback}>
          {activeTab === 'settlements' ? (
            <Receivables role={role} english={english} api={api} notify={showToast} userName={user?.fullName}
              navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
          ) : activeTab === 'sales' ? (
            <SalesReport role={role} english={english} api={api} filters={mergedFilters} open={navigationOptions.open} section={incomingSection}
              onFilterChange={onFilterChange} onNavigate={onNavigate} />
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
      </ReportTabs>
    </div>
  );
}
