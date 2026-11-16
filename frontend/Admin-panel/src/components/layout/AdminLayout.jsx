import { useState } from 'react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import styles from './AdminLayout.module.css';

const PAGE_TITLES = {
  dashboard: 'لوحة التحكم',
  users: 'إدارة المستخدمين',
  stores: 'إدارة المتاجر',
  products: 'إدارة المنتجات',
  'warehouse-stock': 'منح مخزون المستودع',
  'stock-transfers': 'تحويلات البضاعة',
  'warehouse-fulfillment': 'تجهيز حصص المستودع',
  orders: 'إدارة الطلبات',
  finance: 'الإدارة المالية',
  'expenses-vendors': 'مراجعة المصروفات والتجار',
  analytics: 'التقارير والتحليلات',
  messages: 'الرسائل والطلبات',
  notifications: 'إدارة الإشعارات',
  reviews: 'إدارة التقييمات',
  profile: 'الملف الشخصي',
  coupons: 'إدارة الكوبونات',
  'marketing-scene': 'مشهد تسويقي',
};

/**
 * AdminLayout — Root layout wrapper with sidebar and top bar
 *
 * @param {React.ReactNode} children
 * @param {string} activePage
 * @param {function} setActivePage
 * @param {string} adminName — signed-in admin's name from GET /api/admin/profile
 * @param {function} onLogout
 */
export default function AdminLayout({ children, activePage, setActivePage, adminName, onLogout }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebarCollapsed') === 'true';
    } catch {
      return false;
    }
  });

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sidebarCollapsed', String(next));
      } catch {}
      return next;
    });
  }

  return (
    <div className={styles.layout}>
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        activePage={activePage}
        onNavigate={setActivePage}
        badgeCounts={{ messages: 3, notifications: 5, reviews: 2 }}
      />
      <div className={styles.main}>
        <TopBar
          title={PAGE_TITLES[activePage] || 'لوحة التحكم'}
          notificationCount={5}
          adminName={adminName}
          onNotificationClick={() => setActivePage('notifications')}
          onProfileClick={() => setActivePage('profile')}
          onLogout={onLogout}
        />
        <main id="main-content" className={styles.content}>
          {children}
        </main>
      </div>
    </div>
  );
}
