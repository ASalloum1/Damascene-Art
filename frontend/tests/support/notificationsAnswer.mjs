/**
 * What the server answers to `GET …/notifications` when a test gives the list: the filters and the size of the page are
 * the ones that the address asks for (`NotificationIndex`), and the next page goes on after the last row, not after a
 * number of rows.
 *
 * @param {string} url — the address of the request
 * @param {Array<object>} notifications — every one of them, the latest first
 */
export function notificationsAnswer(url, notifications) {
  const query = new URL(url).searchParams;
  const named = ['order', 'alert', 'message', 'financial', 'user'];
  const kind = (row) => (named.includes(row.type) ? row.type : 'other');
  const last = query.get('cursor')?.split('_')[1];
  const rest = notifications.slice(last ? notifications.findIndex((row) => String(row.id) === last) + 1 : 0);
  const rows = rest.filter((row) => (!query.has('read') || row.read === (query.get('read') === '1'))
    && (!query.has('category') || kind(row) === query.get('category')));
  const perPage = Number(query.get('per_page') ?? 25);
  const shown = rows.slice(0, perPage);
  return { data: {
    notifications: shown,
    page: {
      per_page: perPage,
      unread_count: notifications.filter((row) => !row.read).length,
      remaining: rows.length - shown.length,
      next_cursor: rows.length > perPage ? `0_${shown.at(-1).id}` : null,
    },
  } };
}
