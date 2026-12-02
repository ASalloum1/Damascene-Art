import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ToastProvider } from './components/ui/Toast.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { StoreManagerProvider, useStoreManager } from './context/StoreManagerContext.jsx';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import { mockOrders } from './data/mockData.js';
import { menuItems, onlineManagerMenuItems } from './data/menuData.js';
import { useAuth } from './context/AuthContext.jsx';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import styles from './App.module.css';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const ProductsPage = lazy(() => import('./pages/ProductsPage.jsx'));
const PosSalesPage = lazy(() => import('./pages/PosSalesPage.jsx'));
const InventoryPage = lazy(() => import('./pages/InventoryPage.jsx'));
const OrdersPage = lazy(() => import('./pages/OrdersPage.jsx'));
const ReportsPage = lazy(() => import('./pages/ReportsPage.jsx'));
const ReviewsPage = lazy(() => import('./pages/ReviewsPage.jsx'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const MessagesPage = lazy(() => import('./pages/MessagesPage.jsx'));
const MarketingScenePage = lazy(() => import('./pages/MarketingScenePage.jsx'));
const OnlineSalesSourcesPage = lazy(() => import('./pages/OnlineSalesSourcesPage.jsx'));
const OnlineManagerProfilePage = lazy(() => import('./pages/OnlineManagerProfilePage.jsx'));
const StockTransfersPage = lazy(() => import('./pages/StockTransfersPage.jsx'));
const ProductRequestsPage = lazy(() => import('./pages/ProductRequestsPage.jsx'));
const ExpensesVendorsPage = lazy(() => import('./pages/ExpensesVendorsPage.jsx'));
const OrderFulfillmentTasksPage = lazy(() => import('./pages/OrderFulfillmentTasksPage.jsx'));
const OnlineOrdersPage = lazy(() => import('./pages/OnlineOrdersPage.jsx'));
const ReturnsPage = lazy(() => import('./pages/ReturnsPage.jsx'));
const ReturnFollowupsPage = lazy(() => import('./pages/ReturnFollowupsPage.jsx'));
const BranchSettlementsPage = lazy(() => import('./pages/BranchSettlementsPage.jsx'));
const FinancialReportsPage = lazy(() => import('./pages/FinancialReportsPage.jsx'));

const pages = {
  dashboard: DashboardPage,
  products: ProductsPage,
  pos: PosSalesPage,
  inventory: InventoryPage,
  orders: OrdersPage,
  reports: ReportsPage,
  reviews: ReviewsPage,
  'marketing-scene': MarketingScenePage,
  notifications: NotificationsPage,
  profile: ProfilePage,
  messages: MessagesPage,
  'online-sources': OnlineSalesSourcesPage,
  'stock-transfers': StockTransfersPage,
  'online-transfers': StockTransfersPage,
  'product-requests': ProductRequestsPage,
  'my-requests': ProductsPage,
  'expenses-vendors': ExpensesVendorsPage,
  'order-fulfillment-tasks': OrderFulfillmentTasksPage,
  'online-orders': OnlineOrdersPage,
  returns: ReturnsPage,
  'return-followups': ReturnFollowupsPage,
  settlements: BranchSettlementsPage,
  'financial-reports': FinancialReportsPage,
};

function Dashboard() {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const { request } = useStoreManager();
  const english = preferences.language === 'en';
  const isOnlineManager = user?.role === 'online-manager';
  const navigationLabels = english ? {
    products: 'Products',
    inventory: 'Inventory',
    'my-requests': 'My Requests',
    'product-requests': 'Review Requests',
    'online-transfers': 'Online Transfers',
  } : {};
  const navigationItems = (isOnlineManager ? onlineManagerMenuItems : menuItems)
    .map((item) => ({ ...item, label: navigationLabels[item.id] || item.label }));
  const initialParams = new URLSearchParams(window.location.search);
  const initialPage = initialParams.get('page');
  const [selectedPage, setSelectedPage] = useState(() => initialPage === 'stock-transfers' && !isOnlineManager ? 'products' : initialPage || 'dashboard');
  const [navigationOptions, setNavigationOptions] = useState(() => ({ tab: initialParams.get('tab') || (initialPage === 'stock-transfers' && !isOnlineManager ? 'transfers' : undefined) }));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  useEffect(() => {
    document.documentElement.lang = preferences.language;
    document.documentElement.dir = english ? 'ltr' : 'rtl';
    document.body.dataset.authTheme = preferences.theme;
  }, [english, preferences.language, preferences.theme]);
  const activePage = navigationItems.some((item) => item.id === selectedPage)
    ? selectedPage
    : navigationItems[0].id;

  const ActivePage = isOnlineManager && activePage === 'profile'
    ? OnlineManagerProfilePage
    : pages[activePage];

  function navigateToPage(page, options = {}) {
    const branchTransfer = !isOnlineManager && page === 'stock-transfers';
    setSelectedPage(branchTransfer ? 'products' : page);
    setNavigationOptions(branchTransfer
      ? { ...options, tab: 'transfers' }
      : page === 'my-requests' ? { ...options, tab: 'requests' } : options || {});
    setMobileOpen(false);
  }

  const refreshNotifications = useCallback(async () => {
    try {
      const result = await request('notifications');
      setNotificationCount((result?.notifications ?? []).filter((notification) => !notification.read).length);
    } catch (error) {
      console.error('Dashboard.refreshNotifications: failed to load unread count', { status: error?.status, message: error?.message });
    }
  }, [request, setNotificationCount]);

  useEffect(() => {
    const controller = new AbortController();
    request('notifications', controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setNotificationCount((result?.notifications ?? []).filter((notification) => !notification.read).length);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error('Dashboard: failed to load unread notification count', { status: error?.status, message: error?.message });
        }
      });
    window.addEventListener('system-notifications-updated', refreshNotifications);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', refreshNotifications);
    };
  }, [request, refreshNotifications]);

  // Derive sidebar nav badge counts from local mock data.
  // TODO: lift Messages mock to data/mockData.js and wire `messages` here.
  const badgeCounts = useMemo(() => ({
    notifications: notificationCount,
    orders: isOnlineManager ? 0 : mockOrders.filter((o) => o.status === 'جديد').length,
    messages: 0,
  }), [isOnlineManager, notificationCount]);

  return (
    <div className={styles.layout}>
      <Sidebar
        activePage={activePage}
        onNavigate={navigateToPage}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        badgeCounts={badgeCounts}
        items={navigationItems}
        subtitle={isOnlineManager ? 'إدارة المتجر الإلكتروني' : undefined}
      />
      <div className={styles.body}>
        <Header
          activePage={activePage}
          onNavigate={navigateToPage}
          onMobileMenuOpen={() => setMobileOpen(true)}
          notificationCount={badgeCounts.notifications}
          items={navigationItems}
          showNotifications
        />
        <main id="main-content" className={styles.content} aria-label="محتوى الصفحة">
          <div key={activePage} className={styles.pageWrapper}>
            <Suspense fallback={<div className={styles.pageLoading} role="status">{english ? 'Loading page...' : 'جارٍ تحميل الصفحة...'}</div>}>
              <ActivePage onNavigate={navigateToPage} navigationOptions={navigationOptions} />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthPreferencesProvider scope="staff">
      {import.meta.env.BASE_URL === '/' && window.location.pathname === '/staff/login' ? (
        <StaffLoginForm standaloneRole="store" />
      ) : (
        <AuthProvider>
          <StoreManagerProvider>
            <ToastProvider>
              <Dashboard />
            </ToastProvider>
          </StoreManagerProvider>
        </AuthProvider>
      )}
    </AuthPreferencesProvider>
  );
}
