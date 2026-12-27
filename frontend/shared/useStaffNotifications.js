import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRead, NO_READS, readAll, readOne, unreadLeft } from './notificationReads.mjs';
import { createNotificationsReader } from './staffNotificationsReader.mjs';

/** The bell lists the newest few; «جميع الإشعارات» has the rest. */
const NEWEST = 8;

const NOTHING = { rows: [], unread: 0, tick: 0 };

/**
 * The staff's notifications: the newest few with the unread number for the bell, and `load` for the page's own lists.
 *
 * @param {(query: object, signal?: AbortSignal) => Promise<{ notifications, page }>} loadNotifications — stays the same between renders
 */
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
  const [answer, setAnswer] = useState(NOTHING);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // The presses as they are drawn, and the same for a request that leaves in between.
  const [reads, setReads] = useState(NO_READS);
  const latestReads = useRef(NO_READS);
  const note = useCallback((change) => {
    latestReads.current = change(latestReads.current);
    setReads(latestReads.current);
  }, []);

  // One reader per mounted hook, so a newer read cancels an older one across refresh callers.
  const [reader] = useState(createNotificationsReader);

  /** One page of the notifications, `{ rows, page }`; each row knows when it was asked for. */
  const load = useCallback(async (query, signal) => {
    const { tick } = latestReads.current;
    const { notifications, page } = await loadNotifications(query, signal);
    return { rows: notifications.map((row) => ({ ...row, tick })), page, tick };
  }, [loadNotifications]);

  const refresh = useCallback((signal) => reader.read({
    signal,
    load: (current) => load({ per_page: NEWEST }, current),
    onAnswer: ({ rows, page, tick }) => setAnswer({ rows, unread: page.unread_count, tick }),
    setLoading,
    setError,
    failureMessage: english ? 'Could not load notifications' : 'تعذّر تحميل الإشعارات',
    logContext,
  }), [english, load, logContext, reader]);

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
      note((current) => readOne(current, notificationId));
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
  }, [english, logContext, markNotificationRead, note, onReadFailed]);

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      note(readAll);
      return true;
    } catch (err) {
      console.error(`${logContext}.handleMarkAllNotificationsRead: failed`, {
        status: err?.status,
      });
      return false;
    }
  }, [logContext, markAllNotificationsRead, note]);

  return useMemo(() => ({
    notifications: answer.rows,
    isRead: (row) => isRead(reads, row),
    unreadCount: unreadLeft(reads, answer),
    // Another number after each «تحديد الكل كمقروء».
    allReadAt: reads.all,
    loading,
    error,
    refresh,
    load,
    markRead,
    markAllRead,
    select,
  }), [answer, reads, loading, error, refresh, load, markRead, markAllRead, select]);
}
