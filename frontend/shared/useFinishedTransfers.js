import { useCallback, useEffect, useState } from 'react';
import useRowPages from './useRowPages.js';
import useSettled from './useSettled.js';

const NONE = [];

/**
 * The finished transfers, a page at a time (#404): a year of work holds hundreds of them, so the server searches in them
 * and the page asks for more as the reader goes on.
 *
 * @param {(query: object, signal?: AbortSignal) => Promise<{ transfers, page }>} loadFinished — stays the same between renders
 * @param {{ q: string, stock: object | null, openId: number | null }} view — `stock` is the other answer, with the open transfers;
 *   a new one means that a step was taken, so the finished ones are asked for again too
 * @returns `pages` for `ShowMore`, their `rows`, and the `opened` transfer that the address names, wherever it stands
 */
export default function useFinishedTransfers(loadFinished, { q, stock, openId }) {
  const load = useCallback(async (query, signal) => {
    const { transfers, page } = await loadFinished(query, signal);
    return { rows: transfers, page };
  }, [loadFinished]);
  const typed = useSettled(q.trim());
  const [answers, setAnswers] = useState({ stock, count: 0 });
  if (answers.stock !== stock) setAnswers({ stock, count: answers.stock ? answers.count + 1 : 0 });
  const pages = useRowPages(load, [typed ? { q: typed } : {}], answers.count);
  const rows = pages.lists?.[0].rows ?? NONE;

  // A link names a finished transfer that is on no page yet, and a step may just have finished the one that is open.
  const listed = openId === null ? null : [...rows, ...(stock?.transfers ?? NONE)].find((transfer) => transfer.id === openId) ?? null;
  const [last, setLast] = useState(null);
  if (listed && listed !== last) setLast(listed);
  const missing = openId !== null && !listed && Boolean(stock) && !pages.busy;
  useEffect(() => {
    if (!missing) return undefined;
    const controller = new AbortController();
    load({ transfer: openId }, controller.signal)
      .then(({ rows: [found] }) => { if (!controller.signal.aborted && found) setLast(found); })
      .catch((error) => {
        if (!controller.signal.aborted) console.error('useFinishedTransfers: the opened transfer failed', { transferId: openId, status: error?.status, message: error?.message });
      });
    return () => controller.abort();
  }, [load, missing, openId]);

  return { pages, rows, busy: pages.busy || typed !== q.trim(), opened: listed ?? (last?.id === openId ? last : null) };
}
