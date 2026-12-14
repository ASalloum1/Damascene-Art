import { useCallback, useEffect, useRef, useState } from 'react';
import { useEchoNotification } from '@laravel/echo-react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import {
  fetchNotifications,
  fetchSpecialRequests,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/adminApi.js';
import { fetchInternalConversations, fetchSupportConversations } from '../../../../shared/internalMessagingApi.mjs';
import { ensureStaffEcho } from '../../utils/staffEcho.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useStaffNotifications } from '../../../../shared/useStaffNotifications.js';
import { attentionCount, fromApi } from '../../../../shared/specialRequests/requestsModel.js';
import { SPECIAL_REQUESTS_REFRESH, SPECIAL_REQUESTS_UPDATED } from '../../../../shared/specialRequests/events.js';
import { useToast } from '../ui/Toast.jsx';
import styles from './AdminLayout.module.css';
import { NAV_ITEMS } from '../../constants/navigation.js';
import { formatNumber } from '../../utils/formatters.js';
import { BASELINE, prototypeShell, staffVariant } from '../../../../shared/staffPrototype/routes.mjs';
import StaffPrototype, { BaselineSwitcher } from '../../../../shared/staffPrototype/StaffPrototype.jsx';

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
  previewQuery,
  changePreviewQuery,
  onSelectNotification,
  adminName,
  adminId,
  registeredAt,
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
  // «الطلبات المخصصة والجملة»: new or unread requests on the board.
  const [specialRequestsCount, setSpecialRequestsCount] = useState(0);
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

  const refreshSpecialRequests = useCallback(async (signal) => {
    try {
      const data = await fetchSpecialRequests({ signal });
      if (!signal?.aborted) setSpecialRequestsCount(attentionCount((data?.requests ?? []).map(fromApi)));
    } catch (error) {
      if (!signal?.aborted && error?.name !== 'AbortError') {
        console.error('AdminLayout.refreshSpecialRequests: failed to load the special requests count', { status: error?.status });
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchSpecialRequests({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setSpecialRequestsCount(attentionCount((data?.requests ?? []).map(fromApi)));
      })
      .catch(() => {});
    const handleUpdated = (event) => {
      if (typeof event?.detail?.attention === 'number') setSpecialRequestsCount(event.detail.attention);
    };
    window.addEventListener(SPECIAL_REQUESTS_UPDATED, handleUpdated);
    return () => {
      controller.abort();
      window.removeEventListener(SPECIAL_REQUESTS_UPDATED, handleUpdated);
    };
  }, []);

  const handleRealtimeNotification = useCallback(() => {
    void refreshNotifications();
    void refreshMessagesUnread();
    void refreshSpecialRequests();
    window.dispatchEvent(new Event(SPECIAL_REQUESTS_REFRESH));
    window.dispatchEvent(new Event('internal-messages-refresh'));
    window.dispatchEvent(new Event('support-messages-refresh'));
  }, [refreshNotifications, refreshMessagesUnread, refreshSpecialRequests]);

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

  const variant = prototypeShell();
  const baseline = staffVariant() === BASELINE;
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
      {import.meta.env.DEV && variant ? (
        <StaffPrototype
          query={previewQuery}
          changeQuery={changePreviewQuery}
          variant={variant}
          active={activePage}
          title={pageTitle}
          navigate={setActivePage}
          navigationKey={navigationKey}
          items={NAV_ITEMS}
          badges={{ messages: messagesUnreadCount, specialRequests: specialRequestsCount }}
          identity={{ role: 'admin', name: adminName, registeredAt }}
          logout={onLogout}
          formatNumber={formatNumber}
          showToast={showToast}
          feed={{
            notifications, unreadCount: notificationCount, loading: notificationsLoading,
            error: notificationsError, refresh: refreshNotifications, markRead: handleMarkNotificationRead,
            markAllRead: handleMarkAllNotificationsRead, select: onSelectNotification,
          }}
          contentClass={styles.content}
        >
          {children}
        </StaffPrototype>
      ) : (
        <>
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
            badgeCounts={{ messages: messagesUnreadCount, specialRequests: specialRequestsCount }}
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
          {import.meta.env.DEV && baseline ? <BaselineSwitcher /> : null}
        </>
      )}
    </div>
  );
}
