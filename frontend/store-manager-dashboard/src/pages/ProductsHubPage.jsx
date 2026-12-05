import { lazy, Suspense, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const ProductsPage = lazy(() => import('./ProductsPage.jsx'));
const InventoryPage = lazy(() => import('./InventoryPage.jsx'));
const StockTransfersPage = lazy(() => import('./StockTransfersPage.jsx'));
const OnlineSalesSourcesPage = lazy(() => import('./OnlineSalesSourcesPage.jsx'));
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

export default function ProductsHubPage({ onNavigate, navigationOptions = {}, onTabChange }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const isOnlineManager = user?.role === 'online-manager';
  const tabs = isOnlineManager ? ONLINE_TABS : BRANCH_TABS;
  const activeTab = tabs.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : tabs[0].id;

  // The approved quick "refill" product action opens the inventory request modal with that product.
  const [refillProductId, setRefillProductId] = useState(null);
  const selectTab = (tabId) => {
    setRefillProductId(null);
    onTabChange?.(tabId);
  };
  const requestRefill = (productId) => {
    setRefillProductId(productId);
    onTabChange?.('inventory');
  };

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <div className={styles.hub}>
      <div className={styles.tabBar} role="tablist" aria-label={english ? 'Product sections' : 'أقسام إدارة المنتجات'}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`${styles.tabBtn} ${selected ? styles.tabActive : ''}`}
              onClick={() => selectTab(tab.id)}
            >
              {english ? tab.en : tab.ar}
            </button>
          );
        })}
      </div>

      <Suspense fallback={fallback}>
        {activeTab === 'catalog' ? (
          isOnlineManager
            ? <OnlineSalesSourcesPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
            : <ProductsPage key="catalog" embedded onTabChange={onTabChange} onRequestRefill={requestRefill} onNavigate={onNavigate} navigationOptions={{ ...navigationOptions, tab: 'catalog' }} />
        ) : activeTab === 'inventory' ? (
          <InventoryPage onNavigate={onNavigate} navigationOptions={navigationOptions} initialProductId={refillProductId} />
        ) : activeTab === 'transfers' ? (
          <StockTransfersPage embedded={!isOnlineManager} onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : activeTab === 'review-requests' && isOnlineManager ? (
          <ProductRequestsPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <ProductsPage key="requests" embedded onTabChange={onTabChange} onNavigate={onNavigate} navigationOptions={{ ...navigationOptions, tab: 'requests' }} />
        )}
      </Suspense>
    </div>
  );
}
