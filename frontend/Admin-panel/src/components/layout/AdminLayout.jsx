import { useCallback, useState } from 'react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/adminApi.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useStaffNotifications } from '../../../../shared/useStaffNotifications.js';
import styles from './AdminLayout.module.css';

export default function AdminLayout({
  children,
  activePage,
  pageTitle,
  setActivePage,
  onSelectNotification,
  adminName,
  onLogout,
  navigationKey = '',
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebarCollapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const loadNotifications = useCallback((signal) => fetchNotifications({ signal }), []);
  const {
    notifications,
    unreadCount: notificationCount,
    loading: notificationsLoading,
    error: notificationsError,
    refresh: refreshNotifications,
    markRead: handleMarkNotificationRead,
    markAllRead: handleMarkAllNotificationsRead,
  } = useStaffNotifications({
    english,
    logContext: 'AdminLayout',
    loadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  });

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sidebarCollapsed', String(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }

  return (
    <div
      className={styles.layout}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      data-staff-theme={preferences.theme}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        activePage={activePage}
        onNavigate={(page) => {
          setMobileOpen(false);
          setActivePage(page);
        }}
        badgeCounts={{}}
      />
      <div className={styles.main}>
        <TopBar
          title={pageTitle}
          notifications={notifications}
          notificationCount={notificationCount}
          notificationsLoading={notificationsLoading}
          notificationsError={notificationsError}
          adminName={adminName}
          onOpenNotifications={() => refreshNotifications()}
          onRetryNotifications={() => refreshNotifications()}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onSelectNotification={onSelectNotification}
          onProfileClick={() => setActivePage('profile')}
          onLogout={onLogout}
          onMobileMenuOpen={() => setMobileOpen(true)}
          navigationKey={navigationKey}
        />
        <main id="main-content" className={styles.content}>
          {children}
        </main>
      </div>
    </div>
  );
}
