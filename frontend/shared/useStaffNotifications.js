import { useCallback, useEffect, useMemo, useState } from 'react';
import { createNotificationsReader } from './staffNotificationsReader.mjs';

export function useStaffNotifications({
  english = false,
  logContext = 'StaffNotifications',
  loadNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  select,
  // Called with the staff-language message when reading one notification fails (#243); the
  // header has usually closed on the way to the record, so the app shows it (a toast).
  onReadFailed,
}) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // One reader per mounted hook, so a newer read cancels an older one across refresh callers.
  const [reader] = useState(createNotificationsReader);

  const refresh = useCallback((signal) => reader.read({
    signal,
    loadNotifications,
    setNotifications,
    setLoading,
    setError,
    failureMessage: english ? 'Could not load notifications.' : 'تعذّر تحميل الإشعارات.',
    logContext,
  }), [english, loadNotifications, logContext, reader]);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    const onUpdated = () => refresh();
    window.addEventListener('system-notifications-updated', onUpdated);
    return () => {
      controller.abort();
      reader.abort();
      window.removeEventListener('system-notifications-updated', onUpdated);
    };
  }, [reader, refresh]);

  // Both answer whether the server recorded the read; a failure leaves the notifications unread.
  const markRead = useCallback(async (notificationId) => {
    try {
      await markNotificationRead(notificationId);
      setNotifications((current) => current.map((n) => (n.id === notificationId ? { ...n, read: true } : n)));
      return true;
    } catch (err) {
      console.error(`${logContext}.handleMarkNotificationRead: failed`, {
        notificationId,
        status: err?.status,
      });
      onReadFailed?.(english
        ? 'Could not mark the notification as read. Try again.'
        : 'تعذّر تعليم الإشعار كمقروء، أعد المحاولة.');
      return false;
    }
  }, [english, logContext, markNotificationRead, onReadFailed]);

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((current) => current.map((n) => ({ ...n, read: true })));
      return true;
    } catch (err) {
      console.error(`${logContext}.handleMarkAllNotificationsRead: failed`, {
        status: err?.status,
      });
      return false;
    }
  }, [logContext, markAllNotificationsRead]);

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.read).length,
    [notifications],
  );

  return useMemo(() => ({
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
    select,
  }), [notifications, unreadCount, loading, error, refresh, markRead, markAllRead, select]);
}
