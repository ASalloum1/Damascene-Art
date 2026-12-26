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

  // A product's «نقل بضاعة» continues in the transfers tab, which opens its window for it when it mounts. Choosing a
  // tab yourself drops it, so a later visit opens nothing (#243).
  const [transferId, setTransferId] = useState(null);
  const goTo = (tab, productToTransfer = null) => {
    setTransferId(productToTransfer);
    onFilterChange({ ...NO_PRODUCT_FILTERS, tab });
  };
  const startTransfer = (productId) => goTo('transfers', productId);

  const fallback = (
    <div role="status">{english ? 'Loading section…' : 'جارٍ تحميل القسم…'}</div>
  );

  return (
    <ProductsHubChrome english={english} tabs={TABS} activeTab={activeTab} onSelect={(tab) => goTo(tab)}>
      <Suspense fallback={fallback}>
        {activeTab === 'warehouse' ? (
          <WarehouseInventory onTransfer={startTransfer} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage onNavigate={onNavigate} navigationOptions={navigationOptions} transferProductId={transferId} />
        ) : activeTab === 'requests' ? (
          <ProductRequestsManagementPage onNavigate={onNavigate} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : (
          <AdminCatalog onTransfer={startTransfer} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        )}
      </Suspense>
    </ProductsHubChrome>
  );
}
