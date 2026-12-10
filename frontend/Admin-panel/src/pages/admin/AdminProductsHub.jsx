import { lazy, Suspense, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import ProductsHubChrome from '../../../../shared/ProductsHubChrome.jsx';

const AdminCatalog = lazy(() => import('./AdminCatalog.jsx'));
const WarehouseInventory = lazy(() => import('./WarehouseInventory.jsx'));
const StockTransfersPage = lazy(() => import('./StockTransfers.jsx'));
const ProductRequestsManagementPage = lazy(() => import('./ProductRequestsManagement.jsx'));

const TABS = [
  { id: 'catalog', ar: 'المنتجات', en: 'Products' },
  { id: 'warehouse', ar: 'المخزون والمستودع', en: 'Inventory & Warehouse' },
  { id: 'transfers', ar: 'التحويلات', en: 'Transfers' },
  { id: 'requests', ar: 'مراجعة الطلبات', en: 'Review Requests' },
];

export default function AdminProductsHub({ onNavigate, navigationOptions = {}, onTabChange, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : 'catalog';

  // Details actions chosen in the inventory tab continue in the catalog (edit) or the transfers tab.
  const [productAction, setProductAction] = useState(null);
  const runProductAction = (action, id) => {
    setProductAction({ action, id });
    const tab = action === 'transfer' ? 'transfers' : 'catalog';
    // The details window closes first and drops a linked product; the tab change keeps it dropped (#243).
    if (onFilterChange) onFilterChange({ tab, product: undefined, productId: undefined });
    else onTabChange?.(tab);
  };

  const subtitle = english ? 'Manage products, shared QR labels & stock across all stores' : 'عرض وتتبع منتجات كل المتاجر والمستودع وملصقات QR';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <ProductsHubChrome english={english} subtitle={subtitle} tabs={TABS} activeTab={activeTab} onSelect={(tabId) => onTabChange?.(tabId)}>
      <Suspense fallback={fallback}>
        {activeTab === 'warehouse' ? (
          <WarehouseInventory onProductAction={runProductAction} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : activeTab === 'requests' ? (
          <ProductRequestsManagementPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <AdminCatalog onTabChange={onTabChange} productAction={productAction} />
        )}
      </Suspense>
    </ProductsHubChrome>
  );
}
