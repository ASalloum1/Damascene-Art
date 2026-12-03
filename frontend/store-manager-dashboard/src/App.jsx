import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEchoNotification } from '@laravel/echo-react';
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
import { fetchInternalConversations, fetchSupportConversations } from '../../shared/internalMessagingApi.mjs';
import { ensureStaffEcho } from './utils/staffEcho.js';
import styles from './App.module.css';

function StaffNotificationSubscriber({ userId, broadcastChannelKey, onNotify }) {
  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  useEchoNotification(
    `App.Models.User.${userId}.${broadcastChannelKey}`,
    () => {
      onNotifyRef.current();
    },
    [],
    [userId, broadcastChannelKey],
  );

  return null;
}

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
  const navigationItems = isOnlineManager ? onlineManagerMenuItems : menuItems;
  const initialParams = new URLSearchParams(window.location.search);
  const initialPage = initialParams.get('page');
  const initialConversation = initialParams.get('conversation');
  const initialOrder = initialParams.get('order');
  const initialAllocation = initialParams.get('allocation');
  const [selectedPage, setSelectedPage] = useState(() => initialPage === 'stock-transfers' && !isOnlineManager ? 'products' : initialPage || 'dashboard');
  const [navigationOptions, setNavigationOptions] = useState(() => ({
    tab: initialParams.get('tab') || (initialPage === 'stock-transfers' && !isOnlineManager ? 'transfers' : undefined),
    conversationId: initialConversation && /^\d+$/.test(initialConversation) ? Number(initialConversation) : null,
    orderId: initialOrder && /^\d+$/.test(initialOrder) ? Number(initialOrder) : null,
    allocationId: initialAllocation && /^\d+$/.test(initialAllocation) ? Number(initialAllocation) : null,
    navNonce: 0,
  }));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const [messagesUnreadCount, setMessagesUnreadCount] = useState(0);
  const echoReady = ensureStaffEcho(
    user?.id && user?.broadcastChannelKey ? `${user.role}:${user.id}:${user.broadcastChannelKey}` : null,
  );
  const activePage = navigationItems.some((item) => item.id === selectedPage)
    ? selectedPage
    : navigationItems[0].id;

  const ActivePage = isOnlineManager && activePage === 'profile'
    ? OnlineManagerProfilePage
    : pages[activePage];

  function navigateToPage(page, options = {}) {
    const branchTransfer = !isOnlineManager && page === 'stock-transfers';
    setSelectedPage(branchTransfer ? 'products' : page);
    setNavigationOptions({ ...(branchTransfer ? { ...options, tab: 'transfers' } : options || {}), navNonce: Date.now() });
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

  const refreshMessagesUnread = useCallback(async () => {
    try {
      const [internalRes, supportRes] = await Promise.all([
        fetchInternalConversations(),
        isOnlineManager ? fetchSupportConversations().catch(() => ({ total_unread_count: 0 })) : Promise.resolve({ total_unread_count: 0 }),
      ]);
      setMessagesUnreadCount(
        Number(internalRes?.total_unread_count ?? 0) + Number(supportRes?.total_unread_count ?? 0),
      );
    } catch (error) {
      console.error('Dashboard.refreshMessagesUnread: failed to load unread messages count', { status: error?.status, message: error?.message });
    }
  }, [isOnlineManager]);

  const handleRealtimeNotification = useCallback(() => {
    void refreshNotifications();
    void refreshMessagesUnread();
    window.dispatchEvent(new Event('internal-messages-refresh'));
    if (isOnlineManager) {
      window.dispatchEvent(new Event('support-messages-refresh'));
    }
  }, [isOnlineManager, refreshNotifications, refreshMessagesUnread]);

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
    fetchInternalConversations({ signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setMessagesUnreadCount(Number(result?.total_unread_count ?? 0));
        }
      })
      .catch(() => {});
    const handleUnreadUpdate = (event) => {
      if (typeof event?.detail?.total === 'number') {
        setMessagesUnreadCount(event.detail.total);
      } else {
        void refreshMessagesUnread();
      }
    };
    window.addEventListener('system-notifications-updated', refreshNotifications);
    window.addEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', refreshNotifications);
      window.removeEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    };
  }, [request, refreshNotifications, refreshMessagesUnread]);

  const badgeCounts = useMemo(() => ({
    notifications: notificationCount,
    orders: isOnlineManager ? 0 : mockOrders.filter((o) => o.status === 'جديد').length,
    messages: messagesUnreadCount,
  }), [isOnlineManager, notificationCount, messagesUnreadCount]);

  return (
    <div className={styles.layout}>
      {echoReady && user?.id && user?.broadcastChannelKey ? (
        <StaffNotificationSubscriber
          userId={user.id}
          broadcastChannelKey={user.broadcastChannelKey}
          onNotify={handleRealtimeNotification}
        />
      ) : null}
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
