import { lazy, Suspense, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductsHubChrome from '../../../shared/ProductsHubChrome.jsx';
import { NO_PRODUCT_FILTERS } from '../../../shared/productFilters.mjs';

const ProductsPage = lazy(() => import('./ProductsPage.jsx'));
const InventoryPage = lazy(() => import('./InventoryPage.jsx'));
const StockTransfersPage = lazy(() => import('./StockTransfersPage.jsx'));
const ProductRequestsPage = lazy(() => import('./ProductRequestsPage.jsx'));

const BRANCH_TABS = [
  { id: 'catalog', ar: 'المنتجات', en: 'Products' },
  { id: 'inventory', ar: 'المخزون', en: 'Inventory' },
  { id: 'transfers', ar: 'التحويلات', en: 'Transfers' },
  { id: 'requests', ar: 'طلباتي', en: 'My Requests' },
];

const ONLINE_TABS = [
  { id: 'catalog', ar: 'المنتجات', en: 'Products' },
  { id: 'inventory', ar: 'المخزون', en: 'Inventory' },
  { id: 'transfers', ar: 'التحويلات', en: 'Transfers' },
  { id: 'review-requests', ar: 'مراجعة الطلبات', en: 'Review Requests' },
  { id: 'my-requests', ar: 'طلباتي', en: 'My Requests' },
];

export default function ProductsHubPage({ onNavigate, navigationOptions = {}, onFilterChange }) {
  const { user, storeName } = useAuth();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const isOnlineManager = user?.role === 'online-manager';
  const tabs = isOnlineManager ? ONLINE_TABS : BRANCH_TABS;
  const activeTab = tabs.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : tabs[0].id;

  // The approved quick "refill" product action opens the inventory request modal with that product.
  const [refillProductId, setRefillProductId] = useState(null);
  // Details actions chosen in the inventory tab run where the products tab keeps them.
  const [productAction, setProductAction] = useState(null);
  const openTab = (tab) => onFilterChange({ ...NO_PRODUCT_FILTERS, tab });
  const selectTab = (tabId) => {
    setRefillProductId(null);
    setProductAction(null);
    openTab(tabId);
  };
  const requestRefill = (productId) => {
    setRefillProductId(productId);
    openTab('inventory');
  };
  const runProductAction = (action, id) => {
    setRefillProductId(null);
    setProductAction({ action, id });
    const tab = action === 'transfer' ? 'transfers' : 'catalog';
    // The details window closes first and drops a linked product; the tab change keeps it dropped (#243).
    onFilterChange({ ...NO_PRODUCT_FILTERS, tab, product: undefined, productId: undefined });
  };

  const subtitle = isOnlineManager
    ? (english ? 'Manage products, shared QR labels & stock across all stores' : 'عرض وتتبع منتجات كل المتاجر والمستودع وملصقات QR')
    : (english ? <>Manage products &amp; QR labels for <bdi>{storeName}</bdi></> : <>عرض وتتبع منتجات <bdi>{storeName}</bdi> وملصقات QR</>);

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <ProductsHubChrome english={english} subtitle={subtitle} tabs={tabs} activeTab={activeTab} onSelect={selectTab}>
      <Suspense fallback={fallback}>
        {activeTab === 'catalog' ? (
          <ProductsPage key="catalog" embedded onTabChange={openTab} onFilterChange={onFilterChange} onRequestRefill={requestRefill} productAction={productAction} onNavigate={onNavigate} navigationOptions={{ ...navigationOptions, tab: 'catalog' }} />
        ) : activeTab === 'inventory' ? (
          <InventoryPage onProductAction={runProductAction} navigationOptions={navigationOptions} onFilterChange={onFilterChange} initialProductId={refillProductId} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage onNavigate={onNavigate} navigationOptions={navigationOptions} transferProductId={productAction?.action === 'transfer' ? productAction.id : null} />
        ) : activeTab === 'review-requests' && isOnlineManager ? (
          <ProductRequestsPage onNavigate={onNavigate} navigationOptions={navigationOptions} onFilterChange={onFilterChange} />
        ) : (
          <ProductsPage key="requests" embedded onTabChange={openTab} onFilterChange={onFilterChange} onNavigate={onNavigate} navigationOptions={{ ...navigationOptions, tab: 'requests' }} />
        )}
      </Suspense>
    </ProductsHubChrome>
  );
}
