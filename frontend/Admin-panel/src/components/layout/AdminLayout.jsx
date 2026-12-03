import { useCallback, useEffect, useState } from 'react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import { fetchNotifications } from '../../api/adminApi.js';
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
  'branch-settlements': 'تسويات الفروع',
  'financial-reports': 'المبيعات والخزينة',
  'treasury-management': 'إدارة الخزائن',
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
  const [notificationCount, setNotificationCount] = useState(0);

  const refreshNotifications = useCallback(async () => {
    try {
      const result = await fetchNotifications();
      setNotificationCount((result?.notifications ?? []).filter((notification) => !notification.read).length);
    } catch (error) {
      console.error('AdminLayout.refreshNotifications: failed to load unread count', { status: error?.status, message: error?.message });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchNotifications({ signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setNotificationCount((result?.notifications ?? []).filter((notification) => !notification.read).length);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error('AdminLayout: failed to load unread notification count', { status: error?.status, message: error?.message });
        }
      });
    window.addEventListener('system-notifications-updated', refreshNotifications);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', refreshNotifications);
    };
  }, [refreshNotifications]);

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
        badgeCounts={{ messages: 3, notifications: notificationCount, reviews: 2 }}
      />
      <div className={styles.main}>
        <TopBar
          title={PAGE_TITLES[activePage] || 'لوحة التحكم'}
          notificationCount={notificationCount}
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
