import { useMemo, useState } from 'react';
import { ToastProvider } from './components/ui/Toast.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { StoreManagerProvider } from './context/StoreManagerContext.jsx';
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
import { mockNotifications, mockOrders } from './data/mockData.js';
import { menuItems, onlineManagerMenuItems } from './data/menuData.js';
import { useAuth } from './context/AuthContext.jsx';
import OnlineSalesSourcesPage from './pages/OnlineSalesSourcesPage.jsx';
import OnlineManagerProfilePage from './pages/OnlineManagerProfilePage.jsx';
import StockTransfersPage from './pages/StockTransfersPage.jsx';
import ProductRequestsPage from './pages/ProductRequestsPage.jsx';
import ExpensesVendorsPage from './pages/ExpensesVendorsPage.jsx';
import OrderFulfillmentTasksPage from './pages/OrderFulfillmentTasksPage.jsx';
import OnlineOrdersPage from './pages/OnlineOrdersPage.jsx';
import ReturnsPage from './pages/ReturnsPage.jsx';
import ReturnFollowupsPage from './pages/ReturnFollowupsPage.jsx';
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
};

function Dashboard() {
  const { user } = useAuth();
  const isOnlineManager = user?.role === 'online-manager';
  const navigationItems = isOnlineManager ? onlineManagerMenuItems : menuItems;
  const [selectedPage, setSelectedPage] = useState(() => (isOnlineManager ? 'online-orders' : 'dashboard'));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const activePage = navigationItems.some((item) => item.id === selectedPage)
    ? selectedPage
    : navigationItems[0].id;

  const ActivePage = isOnlineManager && activePage === 'profile'
    ? OnlineManagerProfilePage
    : pages[activePage];

  // Derive sidebar nav badge counts from local mock data.
  // TODO: lift Messages mock to data/mockData.js and wire `messages` here.
  const badgeCounts = useMemo(() => ({
    notifications: isOnlineManager ? 0 : mockNotifications.filter((n) => !n.read).length,
    orders: isOnlineManager ? 0 : mockOrders.filter((o) => o.status === 'جديد').length,
    messages: 0,
  }), [isOnlineManager]);

  return (
    <div className={styles.layout}>
      <Sidebar
        activePage={activePage}
        onNavigate={(page) => setSelectedPage(page)}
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
          onNavigate={(page) => setSelectedPage(page)}
          onMobileMenuOpen={() => setMobileOpen(true)}
          notificationCount={badgeCounts.notifications}
          items={navigationItems}
          showNotifications={!isOnlineManager}
        />
        <main id="main-content" className={styles.content} aria-label="محتوى الصفحة">
          <div key={activePage} className={styles.pageWrapper}>
            <ActivePage />
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <StoreManagerProvider>
        <ToastProvider>
          <Dashboard />
        </ToastProvider>
      </StoreManagerProvider>
    </AuthProvider>
  );
}
