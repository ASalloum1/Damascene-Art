import { useState, useMemo, useEffect } from 'react';
import {
  Bell,
  ShoppingCart,
  AlertTriangle,
  MessageSquare,
  DollarSign,
  UserPlus,
  CheckCheck,
} from 'lucide-react';
import Tabs from '../../components/ui/Tabs.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { relativeTime } from '../../utils/formatters.js';
import styles from './Notifications.module.css';
import { describeApiError, fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../../api/adminApi.js';
import { extractMessageLinkTarget } from '../../../../shared/internalMessagingApi.mjs';

const MAIN_TABS = [
  { id: 'center', label: 'مركز الإشعارات' },
];

const FILTER_TABS = [
  { id: 'all', label: 'الكل' },
  { id: 'unread', label: 'غير مقروءة' },
  { id: 'order', label: 'طلبات' },
  { id: 'alert', label: 'تنبيهات' },
  { id: 'message', label: 'رسائل' },
  { id: 'financial', label: 'مالية' },
];


function getTreasuryCountId(notification) {
  if (!notification?.link) return null;
  try {
    const link = new URL(notification.link, window.location.origin);
    return link.pathname === '/admin/financial-reports' ? link.searchParams.get('countId') : null;
  } catch {
    return null;
  }
}

function getNotifIcon(type) {
  const map = {
    order: ShoppingCart,
    alert: AlertTriangle,
    message: MessageSquare,
    financial: DollarSign,
    user: UserPlus,
  };
  return map[type] || Bell;
}

function getNotifVariant(type) {
  const map = {
    order: 'info',
    alert: 'warning',
    message: 'gold',
    financial: 'success',
    user: 'purple',
  };
  return map[type] || 'default';
}

function getNotifIconColor(type) {
  const map = {
    order: 'var(--color-blue)',
    alert: 'var(--color-orange)',
    message: 'var(--color-gold)',
    financial: 'var(--color-green)',
    user: 'var(--color-purple)',
  };
  return map[type] || 'var(--color-text-secondary)';
}

function getNotifIconBg(type) {
  const map = {
    order: 'var(--color-blue-bg)',
    alert: 'var(--color-orange-bg)',
    message: 'var(--color-gold-bg)',
    financial: 'var(--color-green-bg)',
    user: 'var(--color-purple-bg)',
  };
  return map[type] || 'var(--color-cream-dark)';
}

function getNotifTypeLabel(type) {
  const map = {
    order: 'طلب',
    alert: 'تنبيه',
    message: 'رسالة',
    financial: 'مالية',
    user: 'مستخدم',
  };
  return map[type] || type;
}

export default function NotificationsPage({ onNavigate }) {
  const { showToast } = useToast();
  const [mainTab, setMainTab] = useState('center');
  const [filterTab, setFilterTab] = useState('all');
  const [notifications, setNotifications] = useState([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchNotifications({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setNotifications(result?.notifications ?? []);
        setHasLoaded(true);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('AdminNotificationsPage: failed to load notifications', { status: error?.status, message: error?.message });
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setIsLoading(true);
    setRevision((value) => value + 1);
  }

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filterTab === 'all') return true;
      if (filterTab === 'unread') return !n.read;
      return n.type === filterTab;
    });
  }, [notifications, filterTab]);

  const filterTabsWithCounts = useMemo(() => 
    FILTER_TABS.map((t) => ({
      ...t,
      count:
        t.id === 'all'
          ? undefined
          : t.id === 'unread'
          ? unreadCount || undefined
          : undefined,
    })), [unreadCount]);

  async function markAllRead() {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => n.read ? n : { ...n, read: true }));
      window.dispatchEvent(new Event('system-notifications-updated'));
      showToast({ message: 'تم تحديد جميع الإشعارات كمقروءة', type: 'success' });
    } catch (error) {
      console.error('AdminNotificationsPage.markAllRead: failed to update notifications', { status: error?.status, message: error?.message });
      showToast({ message: describeApiError(error, 'تعذّر تحديث الإشعارات.'), type: 'error' });
    }
  }

  async function markRead(id) {
    const notification = notifications.find((item) => item.id === id);
    if (!notification || notification.read) return;
    try {
      await markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      window.dispatchEvent(new Event('system-notifications-updated'));
    } catch (error) {
      console.error('AdminNotificationsPage.markRead: failed to update notification', { notificationId: id, status: error?.status, message: error?.message });
      showToast({ message: describeApiError(error, 'تعذّر تحديث الإشعار.'), type: 'error' });
    }
  }

  return (
    <div className={`${styles.page} page-enter`}>
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <Bell size={35} strokeWidth={2} />
        </div>
        <h1 className={styles.pageTitle}>إدارة الإشعارات</h1>
        {unreadCount > 0 ? (
          <span className={styles.unreadBadge} aria-label={`${unreadCount} إشعارات غير مقروءة`}>
            {unreadCount}
          </span>
        ) : null}
      </header>

      <section className={styles.card}>
        <nav className={styles.mainTabsRow}>
          <Tabs tabs={MAIN_TABS} activeTab={mainTab} onChange={setMainTab} variant="underline" />
        </nav>

        {mainTab === 'center' ? (
          <div className={styles.centerContent}>
            {loadError ? <div className={styles.loadError} role="alert"><span>{describeApiError(loadError, 'تعذّر تحميل الإشعارات.')}</span><Button size="sm" variant="outline" onClick={refresh}>إعادة المحاولة</Button></div> : null}
            {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل الإشعارات...</p> : null}
            <div className={styles.centerToolbar}>
              <Tabs
                tabs={filterTabsWithCounts}
                activeTab={filterTab}
                onChange={setFilterTab}
                variant="pills"
              />
              <Button
                variant="outline"
                size="sm"
                icon={CheckCheck}
                onClick={markAllRead}
                disabled={unreadCount === 0 || isLoading || Boolean(loadError)}
              >
                تحديد الكل كمقروء
              </Button>
            </div>

            <div className={styles.notifList} role="list" aria-label="قائمة الإشعارات">
              {isLoading || !hasLoaded ? null : filtered.length === 0 ? (
                <div className={styles.notifEmpty}>
                  <EmptyState
                    icon={Bell}
                    title="سكون في الأرجاء"
                    description="لا توجد تنبيهات جديدة في الوقت الحالي. سيتم إعلامك فور حدوث أي مستجدات تتعلق بالقطع التراثية."
                  />
                </div>
              ) : (
                filtered.map((notif, index) => {
                  const Icon = getNotifIcon(notif.type);
                  const countId = getTreasuryCountId(notif);
                  const messageTarget = extractMessageLinkTarget(notif.link);
                  return (
                    <div
                      key={notif.id}
                      role="listitem"
                      className={[
                        styles.notifItem,
                        !notif.read ? styles.notifItemUnread : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => markRead(notif.id)}
                      style={{ '--item-index': index }}
                    >
                      <div
                        className={styles.notifIconCircle}
                        style={{
                          backgroundColor: getNotifIconBg(notif.type),
                          color: getNotifIconColor(notif.type),
                        }}
                      >
                        <Icon size={18} strokeWidth={1.8} />
                      </div>
                      <div className={styles.notifBody}>
                        <div className={styles.notifTitleRow}>
                          <span className={styles.notifTitle}><bdi>{notif.title}</bdi></span>
                          <Badge
                            text={getNotifTypeLabel(notif.type)}
                            variant={getNotifVariant(notif.type)}
                            size="sm"
                          />
                        </div>
                        <p className={styles.notifDesc}><bdi>{notif.description}</bdi></p>
                        <span className={styles.notifTime}>{relativeTime(notif.timestamp)}</span>
                        {countId ? <Button
                          className={styles.notifAction}
                          size="sm"
                          variant="outline"
                          onClick={async (event) => {
                            event.stopPropagation();
                            await markRead(notif.id);
                            onNavigate?.('financial-reports', { tab: 'treasury', filters: { countId } });
                          }}
                        >عرض تفاصيل العدّ</Button> : null}
                        {messageTarget ? <Button
                          className={styles.notifAction}
                          size="sm"
                          variant="outline"
                          onClick={async (event) => {
                            event.stopPropagation();
                            await markRead(notif.id);
                            onNavigate?.('messages', { tab: messageTarget.tab, conversationId: messageTarget.conversationId });
                          }}
                        >فتح المحادثة</Button> : null}
                      </div>
                      {!notif.read ? (
                        <span className={styles.unreadDot} aria-label="غير مقروء" />
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

      </section>
    </div>
  );
}
