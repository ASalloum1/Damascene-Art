import { useCallback, useEffect, useMemo, useState } from 'react';
import { ToastProvider } from './components/ui/Toast.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { StoreManagerProvider, useStoreManager } from './context/StoreManagerContext.jsx';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import DashboardPage from './pages/DashboardPage';
import ProductsPage from './pages/ProductsPage';
import PosSalesPage from './pages/PosSalesPage.jsx';
import InventoryPage from './pages/InventoryPage';
import OrdersPage from './pages/OrdersPage';
import ReportsPage from './pages/ReportsPage';
import ReviewsPage from './pages/ReviewsPage';
import NotificationsPage from './pages/NotificationsPage';
import ProfilePage from './pages/ProfilePage';
import MessagesPage from './pages/MessagesPage';
import MarketingScenePage from './pages/MarketingScenePage';
import { mockOrders } from './data/mockData.js';
import { menuItems, onlineManagerMenuItems } from './data/menuData.js';
import { useAuth } from './context/AuthContext.jsx';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import OnlineSalesSourcesPage from './pages/OnlineSalesSourcesPage.jsx';
import OnlineManagerProfilePage from './pages/OnlineManagerProfilePage.jsx';
import StockTransfersPage from './pages/StockTransfersPage.jsx';
import ProductRequestsPage from './pages/ProductRequestsPage.jsx';
import ExpensesVendorsPage from './pages/ExpensesVendorsPage.jsx';
import OrderFulfillmentTasksPage from './pages/OrderFulfillmentTasksPage.jsx';
import OnlineOrdersPage from './pages/OnlineOrdersPage.jsx';
import ReturnsPage from './pages/ReturnsPage.jsx';
import ReturnFollowupsPage from './pages/ReturnFollowupsPage.jsx';
import BranchSettlementsPage from './pages/BranchSettlementsPage.jsx';
import FinancialReportsPage from './pages/FinancialReportsPage.jsx';
import styles from './App.module.css';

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
  const { request } = useStoreManager();
  const isOnlineManager = user?.role === 'online-manager';
  const navigationItems = isOnlineManager ? onlineManagerMenuItems : menuItems;
  const initialParams = new URLSearchParams(window.location.search);
  const initialPage = initialParams.get('page');
  const [selectedPage, setSelectedPage] = useState(() => initialPage === 'stock-transfers' && !isOnlineManager ? 'products' : initialPage || 'dashboard');
  const [navigationOptions, setNavigationOptions] = useState(() => ({ tab: initialParams.get('tab') || (initialPage === 'stock-transfers' && !isOnlineManager ? 'transfers' : undefined) }));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const activePage = navigationItems.some((item) => item.id === selectedPage)
    ? selectedPage
    : navigationItems[0].id;

  const ActivePage = isOnlineManager && activePage === 'profile'
    ? OnlineManagerProfilePage
    : pages[activePage];

  function navigateToPage(page, options = {}) {
    const branchTransfer = !isOnlineManager && page === 'stock-transfers';
    setSelectedPage(branchTransfer ? 'products' : page);
    setNavigationOptions(branchTransfer ? { ...options, tab: 'transfers' } : options || {});
    setMobileOpen(false);
  }

  const refreshNotifications = useCallback(async () => {
    try {
      const result = await request('notifications');
      setNotificationCount((result?.notifications ?? []).filter((notification) => !notification.read).length);
    } catch (error) {
      console.error('Dashboard.refreshNotifications: failed to load unread count', { status: error?.status, message: error?.message });
    }
  }, [request]);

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
            <ActivePage onNavigate={navigateToPage} navigationOptions={navigationOptions} />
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
