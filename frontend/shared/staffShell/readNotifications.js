import { useState } from 'react';

/** A press on a notification opens what it speaks of, and it counts as read. `opened` runs once a page has opened. */
export function openNotification(ui, row, opened) {
  if (!ui.feed.isRead(row)) void ui.feed.markRead(row.id);
  if (!row.link) return;
  if (ui.feed.select(row) === false) ui.fail(ui.t('صفحة هذا الإشعار غير متاحة.', 'This notification’s page is unavailable.'));
  else opened?.();
}

/** What the button «تحديد الكل كمقروء» needs, in the bell and on the page. */
export function useReadAll({ t, feed, fail }) {
  const [pending, setPending] = useState(false);
  async function onClick() {
    setPending(true);
    const done = await feed.markAllRead();
    setPending(false);
    if (!done) fail(t('تعذّرت قراءة الكل، أعد المحاولة.', 'Could not mark all as read. Try again.'));
  }
  return { onClick, disabled: !feed.unreadCount || pending || feed.loading || Boolean(feed.error) };
}
