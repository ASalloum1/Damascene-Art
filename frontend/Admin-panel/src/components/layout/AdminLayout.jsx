import { useCallback, useEffect, useRef, useState } from 'react';
import { useEchoNotification } from '@laravel/echo-react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/adminApi.js';
import { fetchInternalConversations, fetchSupportConversations } from '../../../../shared/internalMessagingApi.mjs';
import { ensureStaffEcho } from '../../utils/staffEcho.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useStaffNotifications } from '../../../../shared/useStaffNotifications.js';
import { useToast } from '../ui/Toast.jsx';
import styles from './AdminLayout.module.css';

function AdminNotificationSubscriber({ userId, broadcastChannelKey, onNotify }) {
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

export default function AdminLayout({
  children,
  activePage,
  pageTitle,
  setActivePage,
  onSelectNotification,
  adminName,
  adminId,
  broadcastChannelKey,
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
  const [messagesUnreadCount, setMessagesUnreadCount] = useState(0);
  const echoReady = ensureStaffEcho(adminId && broadcastChannelKey ? `admin:${adminId}:${broadcastChannelKey}` : null);

  const loadNotifications = useCallback((signal) => fetchNotifications({ signal }), []);
  const { showToast } = useToast();
  const reportReadFailure = useCallback((message) => showToast({ message, type: 'error' }), [showToast]);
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
    onReadFailed: reportReadFailure,
  });

  const refreshMessagesUnread = useCallback(async (signal) => {
    try {
      const [internalRes, supportRes] = await Promise.all([
        fetchInternalConversations({ signal }),
        fetchSupportConversations({ signal }).catch(() => ({ total_unread_count: 0 })),
      ]);
      if (!signal?.aborted) {
        setMessagesUnreadCount(
          Number(internalRes?.total_unread_count ?? 0) + Number(supportRes?.total_unread_count ?? 0),
        );
      }
    } catch (error) {
      if (!signal?.aborted) {
        console.error('AdminLayout.refreshMessagesUnread: failed to load unread messages count', { status: error?.status, message: error?.message });
      }
    }
  }, []);

  const handleRealtimeNotification = useCallback(() => {
    void refreshNotifications();
    void refreshMessagesUnread();
    window.dispatchEvent(new Event('internal-messages-refresh'));
    window.dispatchEvent(new Event('support-messages-refresh'));
  }, [refreshNotifications, refreshMessagesUnread]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchInternalConversations({ signal: controller.signal }),
      fetchSupportConversations({ signal: controller.signal }).catch(() => ({ total_unread_count: 0 })),
    ])
      .then(([internalRes, supportRes]) => {
        if (!controller.signal.aborted) {
          setMessagesUnreadCount(
            Number(internalRes?.total_unread_count ?? 0) + Number(supportRes?.total_unread_count ?? 0),
          );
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
    window.addEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    return () => {
      controller.abort();
      window.removeEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    };
  }, [refreshMessagesUnread]);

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
      {echoReady && adminId && broadcastChannelKey ? (
        <AdminNotificationSubscriber
          userId={adminId}
          broadcastChannelKey={broadcastChannelKey}
          onNotify={handleRealtimeNotification}
        />
      ) : null}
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
        badgeCounts={{ messages: messagesUnreadCount }}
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
