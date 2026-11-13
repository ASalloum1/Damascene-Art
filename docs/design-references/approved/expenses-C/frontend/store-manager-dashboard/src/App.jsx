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
import ExpensesVendorsPrototype from './pages/ExpensesVendorsPrototype.jsx';
import { mockNotifications, mockOrders } from './data/mockData.js';
import styles from './App.module.css';
import { AuthContext } from './context/AuthContext.jsx';

const pages = {
  dashboard: DashboardPage,
  products: ProductsPage,
  inventory: InventoryPage,
  orders: OrdersPage,
  reports: ReportsPage,
  'expenses-vendors': ExpensesVendorsPrototype,
  reviews: ReviewsPage,
  'marketing-scene': MarketingScenePage,
  notifications: NotificationsPage,
  profile: ProfilePage,
  messages: MessagesPage,
};

export default function App() {
  const [activePage, setActivePage] = useState(() => new URLSearchParams(window.location.search).get('prototype') === 'expenses-vendors' ? 'expenses-vendors' : 'dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const ActivePage = pages[activePage];
  const previewMode = new URLSearchParams(window.location.search).get('prototype') === 'expenses-vendors';

  // Derive sidebar nav badge counts from local mock data.
  // TODO: lift Messages mock to data/mockData.js and wire `messages` here.
  const badgeCounts = useMemo(() => ({
    notifications: mockNotifications.filter((n) => !n.read).length,
    orders: mockOrders.filter((o) => o.status === 'جديد').length,
    messages: 0,
  }), []);

  if (previewMode) {
    return (
      <AuthContext.Provider value={{ user: { fullName: 'مدير المتجر', storeName: 'باب توما' }, token: 'local-preview', isLoading: false, error: null, storeId: null, storeName: 'باب توما' }}>
        <div className={styles.layout}>
          <Sidebar activePage={activePage} onNavigate={setActivePage} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((value) => !value)} mobileOpen={mobileOpen} onMobileClose={() => setMobileOpen(false)} badgeCounts={badgeCounts} />
          <div className={styles.body}>
            <Header activePage={activePage} onNavigate={setActivePage} onMobileMenuOpen={() => setMobileOpen(true)} notificationCount={badgeCounts.notifications} />
            <main id="main-content" className={`${styles.content} ev-preview-content`} aria-label="محتوى الصفحة">
              {activePage === 'expenses-vendors' ? <ExpensesVendorsPrototype /> : <div className={styles.pageWrapper}><h2>معاينة صفحة المصاريف</h2><p>اختر «المصاريف وفواتير التجّار» من القائمة الجانبية لمتابعة النموذج.</p><button onClick={() => setActivePage('expenses-vendors')}>فتح صفحة المصاريف</button></div>}
            </main>
          </div>
        </div>
      </AuthContext.Provider>
    );
  }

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
