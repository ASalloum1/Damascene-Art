import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  fetchBranchSettlements,
  fetchFinancialReport,
  fetchStores,
  receiveBranchSettlement,
  releaseBranchSettlementShortfall,
} from '../../api/adminApi.js';
// PROTOTYPE ONLY (#265): variant switching for «المبيعات» and «مستحقّات الفروع».
import { PrototypeSwitcher } from '../../../../shared/prototype265/PrototypeSwitcher.jsx';
import { usePrototypeVariant } from '../../../../shared/prototype265/prototypeParams.js';
import { RECEIVABLES_VARIANTS, SALES_VARIANTS, VARIANT_KEYS } from '../../../../shared/prototype265/variants.js';
import styles from './HubTabs.module.css';

const FinancialReportsPage = lazy(() => import('./FinancialReports.jsx'));
const BranchSettlementsPage = lazy(() => import('./BranchSettlements.jsx'));
const SalesB = lazy(() => import('../../../../shared/prototype265/SalesB.jsx'));
const SalesC = lazy(() => import('../../../../shared/prototype265/SalesC.jsx'));
const ReceivablesB = lazy(() => import('../../../../shared/prototype265/ReceivablesB.jsx'));
const ReceivablesC = lazy(() => import('../../../../shared/prototype265/ReceivablesC.jsx'));
const PROTOTYPE_VIEWS = { sales: { B: SalesB, C: SalesC }, settlements: { B: ReceivablesB, C: ReceivablesC } };
// PROTOTYPE ONLY (#265): the Admin API behind the shared variants.
const PROTOTYPE_API = {
  report: ({ from, to, storeId, signal }) => fetchFinancialReport({ from, to, store_id: storeId ? Number(storeId) : undefined, signal }),
  stores: (signal) => fetchStores({ signal }).then((result) => (result.stores || []).filter((store) => store.status === 'active')),
  settlements: (signal) => fetchBranchSettlements({ signal }),
  receive: (settlementId, body) => receiveBranchSettlement(settlementId, body),
  release: (settlementId, body) => releaseBranchSettlementShortfall(settlementId, body),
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
  // PROTOTYPE ONLY (#265): one variant key per tab; A is the current page, untouched.
  const salesVariant = usePrototypeVariant('reports-sales', VARIANT_KEYS);
  const receivablesVariant = usePrototypeVariant('reports-receivables', VARIANT_KEYS);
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
    : (TABS.some((item) => item.id === navigationOptions.tab) ? navigationOptions.tab : 'sales');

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
        {PrototypeView ? (
          <PrototypeView
            role="admin"
            english={english}
            api={PROTOTYPE_API}
            filters={mergedFilters}
            onFilterChange={onFilterChange}
            notify={showToast}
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
          role="admin"
        />
      ) : null}
    </div>
  );
}
