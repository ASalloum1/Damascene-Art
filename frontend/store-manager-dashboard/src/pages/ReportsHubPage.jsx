import { lazy, Suspense, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
// PROTOTYPE ONLY (#265): variant switching for «المبيعات» and «المستحقّات».
import { PrototypeSwitcher } from '../../../shared/prototype265/PrototypeSwitcher.jsx';
import { usePrototypeVariant } from '../../../shared/prototype265/prototypeParams.js';
import { RECEIVABLES_VARIANTS, SALES_VARIANTS, VARIANT_KEYS } from '../../../shared/prototype265/variants.js';
import styles from './HubTabs.module.css';

const FinancialReportsPage = lazy(() => import('./FinancialReportsPage.jsx'));
const BranchSettlementsPage = lazy(() => import('./BranchSettlementsPage.jsx'));
const SalesB = lazy(() => import('../../../shared/prototype265/SalesB.jsx'));
const SalesC = lazy(() => import('../../../shared/prototype265/SalesC.jsx'));
const ReceivablesB = lazy(() => import('../../../shared/prototype265/ReceivablesB.jsx'));
const ReceivablesC = lazy(() => import('../../../shared/prototype265/ReceivablesC.jsx'));
const PROTOTYPE_VIEWS = { sales: { B: SalesB, C: SalesC }, settlements: { B: ReceivablesB, C: ReceivablesC } };

export default function ReportsHubPage({ onNavigate, navigationOptions = {}, onTabChange, onFilterChange }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const isOnlineManager = user?.role === 'online-manager';
  const { request } = useStoreManager();
  const { showToast } = useToast();
  // PROTOTYPE ONLY (#265): one variant key per tab; A is the current page, untouched.
  const salesVariant = usePrototypeVariant('reports-sales', VARIANT_KEYS);
  const receivablesVariant = usePrototypeVariant('reports-receivables', VARIANT_KEYS);
  const prototypeApi = useMemo(() => ({
    report: ({ from, to, signal }) => request('financialReport', { from, to }, signal),
    settlements: (signal) => request('settlements', signal),
    send: (body) => request('sendSettlement', body),
    receive: (settlementId, body) => request('receiveSettlement', settlementId, body),
  }), [request]);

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

  // PROTOTYPE ONLY (#265): the in-scope tabs; the duplicate `section=settlements` view stays A.
  const prototypeTab = incomingSection === 'settlements' ? null : (activeTab === 'sales' || activeTab === 'settlements' ? activeTab : null);
  const prototypeVariant = prototypeTab === 'sales' ? salesVariant : receivablesVariant;
  const PrototypeView = prototypeTab ? PROTOTYPE_VIEWS[prototypeTab][prototypeVariant] ?? null : null;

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
        {PrototypeView ? (
            <PrototypeView
              role={isOnlineManager ? 'online' : 'branch'}
              english={english}
              api={prototypeApi}
              filters={mergedFilters}
              onFilterChange={onFilterChange}
              notify={showToast}
              userName={user?.fullName}
              focusSettlementId={navigationOptions.settlementId}
              onOpenReceivables={() => handleOuterTabChange('settlements')}
            />
        ) : activeTab === 'settlements' && incomingSection !== 'settlements' ? (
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
      {prototypeTab ? (
        <PrototypeSwitcher
          screen={prototypeTab === 'sales' ? 'reports-sales' : 'reports-receivables'}
          variants={prototypeTab === 'sales' ? SALES_VARIANTS : RECEIVABLES_VARIANTS}
          current={prototypeTab === 'sales' ? salesVariant : receivablesVariant}
          role={isOnlineManager ? 'online' : 'branch'}
        />
      ) : null}
    </div>
  );
}
