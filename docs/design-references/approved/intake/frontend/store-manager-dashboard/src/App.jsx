import { useMemo, useState } from 'react';
import ProductIntakeCardsPrototype from './pages/ProductIntakeCardsPrototype.jsx';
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

function DashboardApp() {
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const ActivePage = pages[activePage];

  // Derive sidebar nav badge counts from local mock data.
  // TODO: lift Messages mock to data/mockData.js and wire `messages` here.
  const badgeCounts = useMemo(() => ({
    notifications: mockNotifications.filter((n) => !n.read).length,
    orders: mockOrders.filter((o) => o.status === 'جديد').length,
    messages: 0,
  }), []);

  return (
    <AuthProvider>
    <StoreManagerProvider>
    <ToastProvider>
      <div className={styles.layout}>
        <Sidebar
          activePage={activePage}
          onNavigate={(page) => setActivePage(page)}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(c => !c)}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
          badgeCounts={badgeCounts}
        />
        <div className={styles.body}>
          <Header
            activePage={activePage}
            onNavigate={(page) => setActivePage(page)}
            onMobileMenuOpen={() => setMobileOpen(true)}
            notificationCount={badgeCounts.notifications}
          />
          <main id="main-content" className={styles.content} aria-label="محتوى الصفحة">
            <div key={activePage} className={styles.pageWrapper}>
              <ActivePage />
            </div>
          </main>
        </div>
      </div>
    </ToastProvider>
    </StoreManagerProvider>
    </AuthProvider>
  );
}

export default function App() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('prototype') === 'product-intake') return <ProductIntakeCardsPrototype />;
  return <DashboardApp />;
}
