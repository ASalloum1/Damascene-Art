import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import ProductsHubChrome from '../../../../shared/ProductsHubChrome.jsx';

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

  const subtitle = english ? 'Manage products, shared QR labels & stock across all stores' : 'عرض وتتبع منتجات كل المتاجر والمستودع وملصقات QR';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <ProductsHubChrome english={english} subtitle={subtitle} tabs={TABS} activeTab={activeTab} onSelect={(tabId) => onTabChange?.(tabId)}>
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
    </ProductsHubChrome>
  );
}
