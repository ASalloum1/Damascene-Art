import { lazy, Suspense, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductsHubChrome from '../../../shared/ProductsHubChrome.jsx';

const ProductsPage = lazy(() => import('./ProductsPage.jsx'));
const InventoryPage = lazy(() => import('./InventoryPage.jsx'));
const StockTransfersPage = lazy(() => import('./StockTransfersPage.jsx'));
const OnlineSalesSourcesPage = lazy(() => import('./OnlineSalesSourcesPage.jsx'));
const ProductRequestsPage = lazy(() => import('./ProductRequestsPage.jsx'));
const OnlineDirectAdd = lazy(() => import('./OnlineDirectAdd.jsx'));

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

export default function ProductsHubPage({ onNavigate, navigationOptions = {}, onTabChange }) {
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
  // Reloads the online catalog after a direct addition.
  const [catalogVersion, setCatalogVersion] = useState(0);
  const selectTab = (tabId) => {
    setRefillProductId(null);
    onTabChange?.(tabId);
  };
  const requestRefill = (productId) => {
    setRefillProductId(productId);
    onTabChange?.('inventory');
  };

  const subtitle = isOnlineManager
    ? (english ? 'Manage products, shared QR labels & stock across all stores' : 'عرض وتتبع منتجات كل المتاجر والمستودع وملصقات QR')
    : (english ? `Manage products & QR labels for ${storeName}` : `عرض وتتبع منتجات ${storeName} وملصقات QR`);

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <ProductsHubChrome english={english} subtitle={subtitle} tabs={tabs} activeTab={activeTab} onSelect={selectTab}>
      <Suspense fallback={fallback}>
        {activeTab === 'catalog' ? (
          isOnlineManager
            ? <OnlineSalesSourcesPage key={catalogVersion} onNavigate={onNavigate} navigationOptions={navigationOptions} />
            : <ProductsPage key="catalog" embedded onTabChange={onTabChange} onRequestRefill={requestRefill} onNavigate={onNavigate} navigationOptions={{ ...navigationOptions, tab: 'catalog' }} />
        ) : activeTab === 'inventory' ? (
          <InventoryPage onNavigate={onNavigate} navigationOptions={navigationOptions} initialProductId={refillProductId} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : activeTab === 'review-requests' && isOnlineManager ? (
          <ProductRequestsPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <ProductsPage key="requests" embedded onTabChange={onTabChange} onNavigate={onNavigate} navigationOptions={{ ...navigationOptions, tab: 'requests' }} />
        )}
        {activeTab === 'catalog' && isOnlineManager ? <OnlineDirectAdd onAdded={() => setCatalogVersion((version) => version + 1)} /> : null}
      </Suspense>
    </ProductsHubChrome>
  );
}
