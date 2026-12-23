import { lazy, Suspense, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import ProductsHubChrome from '../../../../shared/ProductsHubChrome.jsx';
import { NO_PRODUCT_FILTERS } from '../../../../shared/productFilters.mjs';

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

export default function AdminProductsHub({ onNavigate, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : 'catalog';

  // A product's «تعديل البطاقة» or «نقل بضاعة» continues in the catalog or the transfers tab, which open their
  // window for it when they mount. Choosing a tab yourself drops the action, so a later visit opens nothing (#243).
  const [productAction, setProductAction] = useState(null);
  const runProductAction = (action, id) => {
    setProductAction({ action, id });
    const tab = action === 'transfer' ? 'transfers' : 'catalog';
    // The details window closes first and drops a linked product; the tab change keeps it dropped (#243).
    onFilterChange({ ...NO_PRODUCT_FILTERS, tab, product: undefined, productId: undefined });
  };
  const selectTab = (tabId) => {
    setProductAction(null);
    onFilterChange({ ...NO_PRODUCT_FILTERS, tab: tabId });
  };
  const actionFor = (action) => (productAction?.action === action ? productAction : null);

  const subtitle = english ? 'Manage products, shared QR labels & stock across all stores' : 'عرض وتتبع منتجات كل المتاجر والمستودع وملصقات QR';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <ProductsHubChrome english={english} subtitle={subtitle} tabs={TABS} activeTab={activeTab} onSelect={selectTab}>
      <Suspense fallback={fallback}>
        {activeTab === 'warehouse' ? (
          <WarehouseInventory onProductAction={runProductAction} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage onNavigate={onNavigate} navigationOptions={navigationOptions} transferProductId={actionFor('transfer')?.id ?? null} />
        ) : activeTab === 'requests' ? (
          <ProductRequestsManagementPage onNavigate={onNavigate} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : (
          <AdminCatalog onProductAction={runProductAction} productAction={actionFor('edit')} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        )}
      </Suspense>
    </ProductsHubChrome>
  );
}
