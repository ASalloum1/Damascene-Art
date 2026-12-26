// The admin's «الطلبات المخصصة والجملة» page (spec #245): the navy header approved in
// #86 (shared ProductsHubChrome) with «اللوحة» and «السجلّ», over the board (by whose turn it
// is, prototype round 4) or the log (L1). It loads every request, opens the one in
// `?request=` on its own page, and marks it read on opening.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { History, LayoutGrid, PackagePlus } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import RequestsBoard from './RequestsBoard.jsx';
import RequestsLog from './RequestsLog.jsx';
import { scopeClass } from './RequestParts.jsx';
import { attentionCount, countRequests, formatNumber, fromApi, isRefusedMove, onBoard } from './requestsModel.js';
import { SPECIAL_REQUESTS_REFRESH, SPECIAL_REQUESTS_UPDATED } from './events.js';
import '../approvedRestockTheme.css';
import s from './SpecialRequestsPage.module.css';

function announce(requests) {
  window.dispatchEvent(new CustomEvent(SPECIAL_REQUESTS_UPDATED, { detail: { attention: attentionCount(requests) } }));
}

/**
 * @param api `{ list({ signal }), setRead(id, read), log(period, { signal }) }`
 * @param view 'board' | 'log'
 * @param periodKey the log's period (`?period=`), or null for the current month
 * @param selectedId the request in `?request=`, or null
 * @param filters `{ search, type, turn }`, the board's filters in the URL
 * @param onFilters `({ search?, type?, turn? })` puts changed ones in the URL
 * @param onNavigate `({ view, period, request })` puts the page's place in the URL
 * @param notify the host app's toast
 * @param handlers the saves the board can make (see useRequestActions). A save resolves to
 *   `{ request }`, which replaces the request on the board; a refused move reloads the list.
 */
export default function SpecialRequestsPage({
  api, view = 'board', periodKey = null, selectedId = null, filters, onFilters, onNavigate, notify, handlers,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [requests, setRequests] = useState([]);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const inLog = view === 'log';

  const active = selectedId ? requests.find((request) => request.id === selectedId) : null;
  // A notification can name a request sent after the list loaded: that id makes the list load once more.
  const missingId = status === 'ready' && selectedId && !active ? selectedId : null;

  useEffect(() => {
    const controller = new AbortController();
    api.list({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRequests((data?.requests ?? []).map(fromApi));
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('SpecialRequestsPage.load: failed to load special requests', { status: error?.status });
        setLoadError(error);
        setStatus('error');
      });
    return () => controller.abort();
  }, [api, reloadKey, missingId]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const retry = useCallback(() => {
    setStatus('loading');
    reload();
  }, [reload]);

  useEffect(() => {
    window.addEventListener(SPECIAL_REQUESTS_REFRESH, reload);
    return () => window.removeEventListener(SPECIAL_REQUESTS_REFRESH, reload);
  }, [reload]);

  useEffect(() => {
    if (status === 'ready') announce(requests);
  }, [status, requests]);

  const replaceRequest = useCallback((id, data, fallback) => {
    const updated = data?.request ? fromApi(data.request) : fallback;
    setRequests((list) => list.map((item) => (item.id === id ? { ...item, ...updated } : item)));
  }, []);

  // Opening a request marks it read (and, on the server, a new one moves to «قيد المعالجة»).
  const activeId = active?.id ?? null;
  const activeUnread = Boolean(active?.unread);
  useEffect(() => {
    if (!activeId || !activeUnread) return;
    api.setRead(activeId, true)
      .then((data) => replaceRequest(activeId, data, { unread: false }))
      .catch((error) => {
        console.error('SpecialRequestsPage.markRead: failed to mark the request read', { requestId: activeId, status: error?.status });
      });
  }, [api, activeId, activeUnread, replaceRequest]);

  // Every save that answers with the request replaces it on the board. A move the request's stage
  // no longer allows (another tab moved it) reloads the list, so the stale button goes away.
  const savingHandlers = useMemo(() => {
    if (!handlers) return handlers;
    const wrapped = {};
    for (const [name, save] of Object.entries(handlers)) {
      wrapped[name] = typeof save !== 'function' ? save : async (request, ...args) => {
        try {
          const data = await save(request, ...args);
          if (data?.request) replaceRequest(request.id, data);
          return data;
        } catch (error) {
          if (isRefusedMove(error)) reload();
          throw error;
        }
      };
    }
    return wrapped;
  }, [handlers, replaceRequest, reload]);

  const showBoard = useCallback(() => onNavigate({ view: 'board' }), [onNavigate]);
  const showLog = useCallback((period = null) => onNavigate({ view: 'log', period }), [onNavigate]);
  const openRequest = useCallback((id) => {
    onNavigate(inLog ? { view: 'log', period: periodKey, request: id } : { view: 'board', request: id });
  }, [onNavigate, inLog, periodKey]);

  const markUnread = useCallback(async (request) => {
    try {
      replaceRequest(request.id, await api.setRead(request.id, false), { unread: true });
      onNavigate({ view: 'board' });
    } catch (error) {
      console.error('SpecialRequestsPage.markUnread: failed to mark the request unread', { requestId: request.id, status: error?.status });
      notify?.({ type: 'error', message: english ? 'The request was not marked unread. Try again.' : 'لم يُحدَّد الطلب كغير مقروء. أعد المحاولة.' });
    }
  }, [api, replaceRequest, onNavigate, notify, english]);

  const onBoardCount = useMemo(() => countRequests(requests.filter(onBoard)).all, [requests]);
  // Back from a request leads where it was opened from. One that has left the board, opened
  // from the board's address (a notification, or after its last step there), gets a neutral
  // «رجوع» rather than a promise to find it on the board.
  let backLabel = english ? 'Back to the board' : 'العودة إلى اللوحة';
  if (inLog) backLabel = english ? 'Back to the log' : 'العودة إلى السجلّ';
  else if (active && !onBoard(active)) backLabel = english ? 'Back' : 'رجوع';

  return (
    <div className={`${scopeClass} ${s.page} page-enter`} data-approved-theme="" dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <header className={s.pageHeader}>
        <div className={s.titleBlock}>
          <div className={s.headerIcon}><PackagePlus size={30} aria-hidden="true" /></div>
          <div>
            <h1 className={s.pageTitle}>{english ? 'Custom & Wholesale Requests' : 'الطلبات المخصصة والجملة'}</h1>
            <p className={s.pageSubtitle}>
              {english
                ? 'Requests customers send from the site: custom orders, restoration requests, and quantities for organizations.'
                : 'طلبات يرسلها العملاء من الموقع: طلبات مخصصة، وطلبات ترميم، وكميات للجهات والشركات.'}
            </p>
          </div>
        </div>
        <div className={s.viewSwitch} role="group" aria-label={english ? 'View' : 'العرض'}>
          <button type="button" aria-pressed={!inLog} onClick={showBoard}>
            <LayoutGrid size={16} aria-hidden="true" />
            {english ? 'Board' : 'اللوحة'}
            {status === 'ready' ? <span className={`${s.viewCount} centred-digits`}>{formatNumber(onBoardCount, english)}</span> : null}
          </button>
          <button type="button" aria-pressed={inLog} onClick={() => showLog()}>
            <History size={16} aria-hidden="true" />
            {english ? 'Log' : 'السجلّ'}
          </button>
        </div>
      </header>

      {inLog && !selectedId ? (
        <RequestsLog
          api={api}
          periodKey={periodKey}
          onPeriod={(key) => showLog(key)}
          onOpen={openRequest}
          english={english}
        />
      ) : (
        <RequestsBoard
          requests={requests}
          status={status}
          loadError={loadError}
          onRetry={retry}
          filters={filters}
          onFilters={onFilters}
          selectedId={status === 'ready' ? selectedId : null}
          onOpen={(id) => (id ? openRequest(id) : onNavigate(inLog ? { view: 'log', period: periodKey } : { view: 'board' }))}
          onMarkUnread={markUnread}
          // A page opened from the log has «العودة إلى السجلّ»; it does not offer the log again.
          onShowLog={inLog ? undefined : () => showLog()}
          backLabel={backLabel}
          english={english}
          notify={notify}
          handlers={savingHandlers}
        />
      )}
    </div>
  );
}
