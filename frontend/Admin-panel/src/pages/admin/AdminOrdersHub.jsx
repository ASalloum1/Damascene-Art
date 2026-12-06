import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const WarehouseFulfillmentPage = lazy(() => import('./WarehouseFulfillment.jsx'));
const OrdersManagementPage = lazy(() => import('./OrdersManagement.jsx'));

const TABS = [
  { id: 'fulfillment', ar: 'طلبات التجهيز', en: 'Fulfillment Tasks' },
  { id: 'all-orders', ar: 'كل الطلبات', en: 'All Orders' },
];

export default function AdminOrdersHub({ onNavigate, navigationOptions = {}, onTabChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : 'fulfillment';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <div className={styles.hub}>
      <div className={styles.tabBar} role="tablist" aria-label={english ? 'Order sections' : 'أقسام طلبات الزبائن'}>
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
        {activeTab === 'all-orders' ? (
          <OrdersManagementPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        ) : (
          <WarehouseFulfillmentPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
        )}
      </Suspense>
    </div>
  );
}
