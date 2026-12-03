import { useCallback, useEffect, useRef, useState } from 'react';
import { useEchoNotification } from '@laravel/echo-react';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import { fetchNotifications } from '../../api/adminApi.js';
import { fetchInternalConversations, fetchSupportConversations } from '../../../../shared/internalMessagingApi.mjs';
import { ensureStaffEcho } from '../../utils/staffEcho.js';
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
export default function AdminLayout({
  children,
  activePage,
  setActivePage,
  adminName,
  adminId,
  broadcastChannelKey,
  onLogout,
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebarCollapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [notificationCount, setNotificationCount] = useState(0);
  const [messagesUnreadCount, setMessagesUnreadCount] = useState(0);
  const echoReady = ensureStaffEcho(adminId && broadcastChannelKey ? `admin:${adminId}:${broadcastChannelKey}` : null);

  const refreshNotifications = useCallback(async () => {
    try {
      const result = await fetchNotifications();
      setNotificationCount((result?.notifications ?? []).filter((notification) => !notification.read).length);
    } catch (error) {
      console.error('AdminLayout.refreshNotifications: failed to load unread count', { status: error?.status, message: error?.message });
    }
  }, []);

  const refreshMessagesUnread = useCallback(async () => {
    try {
      const [internalRes, supportRes] = await Promise.all([
        fetchInternalConversations(),
        fetchSupportConversations().catch(() => ({ total_unread_count: 0 })),
      ]);
      setMessagesUnreadCount(
        Number(internalRes?.total_unread_count ?? 0) + Number(supportRes?.total_unread_count ?? 0),
      );
    } catch (error) {
      console.error('AdminLayout.refreshMessagesUnread: failed to load unread messages count', { status: error?.status, message: error?.message });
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
    fetchInternalConversations({ signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setMessagesUnreadCount(Number(result?.total_unread_count ?? 0));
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
    window.addEventListener('system-notifications-updated', refreshNotifications);
    window.addEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', refreshNotifications);
      window.removeEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    };
  }, [refreshNotifications, refreshMessagesUnread]);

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
        activePage={activePage}
        onNavigate={setActivePage}
        badgeCounts={{ messages: messagesUnreadCount, notifications: notificationCount, reviews: 2 }}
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
