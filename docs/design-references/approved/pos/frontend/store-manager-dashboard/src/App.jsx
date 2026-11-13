import { useMemo, useState } from 'react';
import { ToastProvider } from './components/ui/Toast.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { StoreManagerProvider } from './context/StoreManagerContext.jsx';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import DashboardPage from './pages/DashboardPage';
import ProductsPage from './pages/ProductsPage';
import InventoryPage from './pages/InventoryPage';
import OrdersPage from './pages/OrdersPage';
import ReportsPage from './pages/ReportsPage';
import ReviewsPage from './pages/ReviewsPage';
import NotificationsPage from './pages/NotificationsPage';
import ProfilePage from './pages/ProfilePage';
import MessagesPage from './pages/MessagesPage';
import MarketingScenePage from './pages/MarketingScenePage';
import PosPrototypePage from './pages/PosPrototypePage.jsx';
import { mockNotifications, mockOrders } from './data/mockData.js';
import styles from './App.module.css';

const pages = {
  dashboard: DashboardPage,
  products: ProductsPage,
  inventory: InventoryPage,
  orders: OrdersPage,
  reports: ReportsPage,
  reviews: ReviewsPage,
  'marketing-scene': MarketingScenePage,
  notifications: NotificationsPage,
  profile: ProfilePage,
  messages: MessagesPage,
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isPosPrototype = import.meta.env.DEV
    && new URLSearchParams(window.location.search).get('prototype') === 'pos';

  const ActivePage = pages[activePage];

  // Derive sidebar nav badge counts from local mock data.
  // TODO: lift Messages mock to data/mockData.js and wire `messages` here.
  const badgeCounts = useMemo(() => ({
    notifications: mockNotifications.filter((n) => !n.read).length,
    orders: mockOrders.filter((o) => o.status === 'جديد').length,
    messages: 0,
  }), []);

  const navigateToPage = (page) => {
    if (new URLSearchParams(window.location.search).get('prototype') === 'pos') {
      const url = new URL(window.location.href);
      url.searchParams.delete('prototype');
      url.searchParams.delete('variant');
      window.history.replaceState({}, '', url);
    }
    setActivePage(page);
  };

  return (
    <AuthProvider prototypeMode={isPosPrototype}>
    <StoreManagerProvider>
    <ToastProvider>
      <div className={styles.layout}>
        <Sidebar
          activePage={isPosPrototype ? 'pos-prototype' : activePage}
          onNavigate={navigateToPage}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(c => !c)}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
          badgeCounts={badgeCounts}
        />
        <div className={styles.body}>
          <Header
            activePage={isPosPrototype ? 'pos-prototype' : activePage}
            titleOverride={isPosPrototype ? 'البيع الحضوري' : undefined}
            onNavigate={navigateToPage}
            onMobileMenuOpen={() => setMobileOpen(true)}
            notificationCount={badgeCounts.notifications}
          />
          <main id="main-content" className={styles.content} aria-label="محتوى الصفحة">
            <div key={isPosPrototype ? 'pos-prototype' : activePage} className={styles.pageWrapper}>
              {isPosPrototype ? <PosPrototypePage /> : <ActivePage />}
            </div>
          </main>
        </div>
      </div>
    </ToastProvider>
    </StoreManagerProvider>
    </AuthProvider>
  );
}
