import { useCallback, useEffect, useMemo, useState } from 'react';
import { openedRequest, REQUEST_TYPES, requestFilters, requestList, requestPage } from './requestModel.mjs';

const NO_ANSWER = { load: null, asked: null, data: null, error: null };
const TYPING_PAUSE = 250;

/** The value once nobody has changed it for a moment. */
function useSettled(value) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const pause = setTimeout(() => setSettled(value), TYPING_PAUSE);
    return () => clearTimeout(pause);
  }, [value]);
  return settled;
}

/** The last answer to a question. It stays until the next one arrives; the answers of another session do not. */
function useAnswer(load, question, version) {
  const [answer, setAnswer] = useState(NO_ANSWER);
  const key = question ? JSON.stringify(question) : null;
  const asked = `${version} ${key}`;
  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    load(JSON.parse(key), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setAnswer({ load, asked, data, error: null });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('useProductRequests: requests failed', { question: key, status: error?.status, message: error?.message });
        setAnswer((last) => ({ load, asked, data: last.load === load ? last.data : null, error }));
      });
    return () => controller.abort();
  }, [load, key, asked]);
  const { data, error, asked: answered } = answer.load === load ? answer : NO_ANSWER;
  return { data, error, busy: key !== null && answered !== asked };
}

/**
 * The product requests that a page lists (#404): the open ones all at once, and every request page by page when the
 * reader asks for all states, because a year of work holds hundreds of them.
 *
 * @param {(query: object, signal: AbortSignal) => Promise<{ requests, page }>} load — stays the same between renders
 * @param {{ query: object, types?: string[], lang?: string }} view — `query` is the page's address query
 * @returns the rows with their counts, the `open` requests, the `opened` one that the address names, and `refresh`
 */
export default function useProductRequests(load, { query = {}, types = REQUEST_TYPES, lang = 'ar' }) {
  const filters = requestFilters(query, types);
  const everything = filters.status === 'all';
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((current) => current + 1), []);

  const { data: openData, error: openError, busy: openBusy } = useAnswer(load, { state: 'open' }, version);
  const open = useMemo(() => (openData?.requests ?? []).filter((item) => types.includes(item.type)), [openData, types]);

  // Other filters start again at the first page.
  const q = useSettled(filters.q);
  const listed = JSON.stringify([q, filters.type, filters.sort]);
  const [turned, setTurned] = useState({ listed, page: 1 });
  const [pageSize, setPageSize] = useState(25);
  const page = turned.listed === listed ? turned.page : 1;
  const whole = useAnswer(load, everything ? {
    page, per_page: pageSize, sort: filters.sort, ...(q.trim() ? { q } : {}), ...(filters.type === 'all' ? {} : { type: filters.type }),
  } : null, version);

  // A link may name a request that is finished, and a decision may finish the one that is open beside the list.
  const id = query.requestId ?? query.request ?? null;
  const found = openedRequest(open, query) ?? openedRequest(whole.data?.requests ?? [], query);
  const single = useAnswer(load, id !== null && openData && !found ? { request: id } : null, version);
  const [last, setLast] = useState(null);
  const answer = found ?? (single.busy ? null : openedRequest(single.data?.requests ?? [], query));
  if (answer && answer !== last) setLast(answer);
  const opened = answer ?? openedRequest(last ? [last] : [], query);

  const { type, sort, status } = filters;
  const list = useMemo(
    () => (everything ? requestPage(whole.data) : requestList(open, { q: filters.q, type, sort, status }, types, lang)),
    [everything, whole.data, open, filters.q, type, sort, status, types, lang],
  );
  return {
    ...list,
    filters,
    open,
    opened: opened && types.includes(opened.type) ? opened : null,
    loaded: Boolean(openData),
    /** The rows of the last question stand until those of the new one arrive. */
    busy: everything ? whole.busy || q !== filters.q : openBusy,
    waiting: everything && !whole.data,
    error: openError ?? (everything ? whole.error : null),
    refresh,
    pagination: everything && whole.data?.page ? {
      page: whole.data.page.page,
      pageSize: whole.data.page.per_page,
      total: whole.data.page.total,
      onPageChange: (next) => setTurned({ listed, page: next }),
      onPageSizeChange: (size) => { setPageSize(size); setTurned({ listed, page: 1 }); },
    } : null,
  };
}
