/**
 * What the server answers to `GET …/notifications` when a test gives the list: the filters and the size of the page are
 * the ones that the address asks for (`NotificationIndex`), and all of it fits on the first page or two.
 *
 * @param {string} url — the address of the request
 * @param {Array<object>} notifications — every one of them, the latest first
 */
export function notificationsAnswer(url, notifications) {
  const query = new URL(url).searchParams;
  const named = ['order', 'alert', 'message', 'financial', 'user'];
  const kind = (row) => (named.includes(row.type) ? row.type : 'other');
  const rows = notifications.filter((row) => (!query.has('read') || row.read === (query.get('read') === '1'))
    && (!query.has('category') || kind(row) === query.get('category')));
  const perPage = Number(query.get('per_page') ?? 25);
  const from = Number(query.get('cursor')?.split('_')[1] ?? 0);
  return { data: {
    notifications: rows.slice(from, from + perPage),
    page: {
      per_page: perPage,
      unread_count: notifications.filter((row) => !row.read).length,
      total: rows.length,
      next_cursor: rows.length > from + perPage ? `0_${from + perPage}` : null,
    },
  } };
}
