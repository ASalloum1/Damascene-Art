import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const ProductsManagementPage = lazy(() => import('./ProductsManagement.jsx'));
const WarehouseAllowancesPage = lazy(() => import('./WarehouseAllowances.jsx'));
const StockTransfersPage = lazy(() => import('./StockTransfers.jsx'));
const ProductRequestsManagementPage = lazy(() => import('./ProductRequestsManagement.jsx'));

const TABS = [
  { id: 'catalog', ar: 'المنتجات', en: 'Products' },
  { id: 'warehouse', ar: 'المخزون والمستودع', en: 'Inventory & Warehouse' },
  { id: 'transfers', ar: 'التحويلات', en: 'Transfers' },
  { id: 'requests', ar: 'مراجعة الطلبات', en: 'Review Requests' },
];

export default function AdminProductsHub({ onNavigate, navigationOptions = {}, onTabChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : 'catalog';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <div className={styles.hub}>
      <div className={styles.tabBar} role="tablist" aria-label={english ? 'Product sections' : 'أقسام إدارة المنتجات'}>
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
        {activeTab === 'warehouse' ? (
          <WarehouseAllowancesPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : activeTab === 'requests' ? (
          <ProductRequestsManagementPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <ProductsManagementPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        )}
      </Suspense>
    </div>
  );
}
