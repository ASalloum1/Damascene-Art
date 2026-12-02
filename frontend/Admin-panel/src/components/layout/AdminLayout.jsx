import { useCallback, useEffect, useMemo, useState } from 'react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/adminApi.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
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
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');

  const refreshNotifications = useCallback(async (signal) => {
    setNotificationsLoading(true);
    setNotificationsError('');
    try {
      const result = await fetchNotifications({ signal });
      if (!signal?.aborted) {
        setNotifications(result?.notifications ?? []);
        setNotificationsError('');
      }
    } catch (error) {
      if (!signal?.aborted) {
        setNotificationsError(
          english ? 'Could not load notifications.' : 'تعذّر تحميل الإشعارات.',
        );
        console.error('AdminLayout.refreshNotifications: failed to load notifications', {
          status: error?.status,
          message: error?.message,
        });
      }
    } finally {
      if (!signal?.aborted) setNotificationsLoading(false);
    }
  }, [english]);

  useEffect(() => {
    const controller = new AbortController();
    refreshNotifications(controller.signal);
    const onUpdated = () => refreshNotifications();
    window.addEventListener('system-notifications-updated', onUpdated);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', onUpdated);
    };
  }, [refreshNotifications]);

  const handleMarkNotificationRead = useCallback(async (notificationId) => {
    try {
      await markNotificationRead(notificationId);
      setNotifications((current) => current.map((n) => (n.id === notificationId ? { ...n, read: true } : n)));
    } catch (error) {
      console.error('AdminLayout.handleMarkNotificationRead: failed', { notificationId, status: error?.status });
    }
  }, []);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((current) => current.map((n) => ({ ...n, read: true })));
    } catch (error) {
      console.error('AdminLayout.handleMarkAllNotificationsRead: failed', { status: error?.status });
    }
  }, []);

  const notificationCount = useMemo(
    () => notifications.filter((notification) => !notification.read).length,
    [notifications],
  );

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
