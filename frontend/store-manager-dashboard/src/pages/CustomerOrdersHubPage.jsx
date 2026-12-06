import { lazy, Suspense } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './HubTabs.module.css';

const OnlineOrdersPage = lazy(() => import('./OnlineOrdersPage.jsx'));
const ReturnFollowupsPage = lazy(() => import('./ReturnFollowupsPage.jsx'));

const TABS = [
  { id: 'orders', ar: 'الطلبات', en: 'Orders' },
  { id: 'returns', ar: 'المرتجعات', en: 'Returns' },
];

export default function CustomerOrdersHubPage({ onNavigate, navigationOptions = {}, onTabChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const activeTab = TABS.some((item) => item.id === navigationOptions.tab)
    ? navigationOptions.tab
    : 'orders';

  const fallback = (
    <div role="status">{english ? 'Loading section...' : 'جارٍ تحميل القسم...'}</div>
  );

  return (
    <div className={styles.hub}>
      <div className={styles.tabBar} role="tablist" aria-label={english ? 'Customer order sections' : 'أقسام طلبات الزبائن'}>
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
        {activeTab === 'returns'
          ? <ReturnFollowupsPage onNavigate={onNavigate} navigationOptions={navigationOptions} />
          : <OnlineOrdersPage onNavigate={onNavigate} navigationOptions={navigationOptions} />}
      </Suspense>
    </div>
  );
}
