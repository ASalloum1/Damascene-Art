import { useCallback, useEffect, useMemo, useState } from 'react';

export function useStaffNotifications({
  english = false,
  logContext = 'StaffNotifications',
  loadNotifications,
  markNotificationRead,
  markAllNotificationsRead,
}) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const result = await loadNotifications(signal);
      if (!signal?.aborted) {
        setNotifications(result?.notifications ?? []);
        setError('');
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(english ? 'Could not load notifications.' : 'تعذّر تحميل الإشعارات.');
        console.error(`${logContext}.refreshNotifications: failed to load notifications`, {
          status: err?.status,
          message: err?.message,
        });
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [english, loadNotifications, logContext]);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    const onUpdated = () => refresh();
    window.addEventListener('system-notifications-updated', onUpdated);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', onUpdated);
    };
  }, [refresh]);

  const markRead = useCallback(async (notificationId) => {
    try {
      await markNotificationRead(notificationId);
      setNotifications((current) => current.map((n) => (n.id === notificationId ? { ...n, read: true } : n)));
    } catch (err) {
      console.error(`${logContext}.handleMarkNotificationRead: failed`, {
        notificationId,
        status: err?.status,
      });
    }
  }, [logContext, markNotificationRead]);

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((current) => current.map((n) => ({ ...n, read: true })));
    } catch (err) {
      console.error(`${logContext}.handleMarkAllNotificationsRead: failed`, {
        status: err?.status,
      });
    }
  }, [logContext, markAllNotificationsRead]);

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.read).length,
    [notifications],
  );

  return {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
  };
}
