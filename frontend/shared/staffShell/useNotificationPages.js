import { useCallback, useEffect, useState } from 'react';

const PER_PAGE = 25;
const NONE = { asked: null, lists: null, failed: false };

/**
 * The notifications that the page shows, in one list or more, each of them loaded further as the reader goes on (#404).
 * After other filters the last lists stay until the new ones are here (`busy`).
 *
 * @param {(query: object, signal?: AbortSignal) => Promise<{ rows, page }>} load — `feed.load`
 * @param {Array<object>} queries — the filters of each list
 */
export default function useNotificationPages(load, queries) {
  const key = JSON.stringify(queries);
  const [version, setVersion] = useState(0);
  const asked = `${version} ${key}`;
  const [found, setFound] = useState(NONE);
  // Which list is loading its next page, and which could not.
  const [turning, setTurning] = useState(null);
  const [stuck, setStuck] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(JSON.parse(key).map((query) => load({ ...query, per_page: PER_PAGE }, controller.signal)))
      .then((lists) => {
        if (controller.signal.aborted) return;
        setFound({ asked, lists, failed: false });
        setStuck(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('useNotificationPages: notifications failed', { queries: key, status: error?.status, message: error?.message });
        setFound({ asked, lists: null, failed: true });
      });
    return () => controller.abort();
  }, [load, key, asked]);

  async function more(index) {
    const list = found.lists[index];
    if (turning !== null || !list.page.next_cursor) return;
    setTurning(index);
    setStuck(null);
    try {
      const next = await load({ ...queries[index], per_page: PER_PAGE, cursor: list.page.next_cursor });
      setFound((current) => (current.asked === asked
        ? { ...current, lists: current.lists.map((each, i) => (i === index ? { page: next.page, rows: [...each.rows, ...next.rows] } : each)) }
        : current));
    } catch (error) {
      console.error('useNotificationPages.more: next page failed', { query: queries[index], status: error?.status, message: error?.message });
      setStuck(index);
    } finally {
      setTurning(null);
    }
  }

  const retry = useCallback(() => setVersion((current) => current + 1), []);
  return { lists: found.lists, failed: found.failed && found.asked === asked, busy: found.asked !== asked, more, turning, stuck, retry };
}
