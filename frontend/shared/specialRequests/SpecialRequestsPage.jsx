// The admin's «الطلبات المخصصة وطلبات الجملة» page (spec #245), ported from the approved
// prototype (#244, 59788eac): the navy header approved in #86 (shared ProductsHubChrome)
// over the request board (variant C). It loads every request, opens the one in
// `?request=` on its own page, and marks it read on opening.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PackagePlus } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import RequestsBoard from './RequestsBoard.jsx';
import { scopeClass } from './RequestParts.jsx';
import { attentionCount, fromApi, isRefusedMove } from './requestsModel.js';
import { SPECIAL_REQUESTS_REFRESH, SPECIAL_REQUESTS_UPDATED } from './events.js';
import '../approvedRestockTheme.css';
import s from './SpecialRequestsPage.module.css';

function announce(requests) {
  window.dispatchEvent(new CustomEvent(SPECIAL_REQUESTS_UPDATED, { detail: { attention: attentionCount(requests) } }));
}

/**
 * @param api `{ list({ signal }) → { requests }, setRead(id, read) → { request } }`
 * @param selectedId the request in `?request=`, or null
 * @param onOpen `(id | null)` puts a request in the URL, or clears it
 * @param notify the host app's toast
 * @param handlers the saves the board can make (see useRequestActions). A stage save resolves to
 *   `{ request }`, which replaces the request on the board; a refused move reloads the list.
 */
export default function SpecialRequestsPage({ api, selectedId = null, onOpen, notify, handlers }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [requests, setRequests] = useState([]);
  const [status, setStatus] = useState('loading');
  const [reloadKey, setReloadKey] = useState(0);

  const active = selectedId ? requests.find((request) => request.id === selectedId) : null;
  // A notification can name a request sent after the list loaded: that id makes the list load once more.
  const missingId = status === 'ready' && selectedId && !active ? selectedId : null;

  useEffect(() => {
    const controller = new AbortController();
    api.list({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = (data?.requests ?? []).map(fromApi);
        setRequests(list);
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('SpecialRequestsPage.load: failed to load special requests', { status: error?.status });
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

  // Opening a request marks it read.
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

  const markUnread = useCallback(async (request) => {
    try {
      replaceRequest(request.id, await api.setRead(request.id, false), { unread: true });
      onOpen(null);
    } catch (error) {
      console.error('SpecialRequestsPage.markUnread: failed to mark the request unread', { requestId: request.id, status: error?.status });
      notify?.({ type: 'error', message: english ? 'The request was not marked unread. Try again.' : 'لم يُحدَّد الطلب كغير مقروء. أعد المحاولة.' });
    }
  }, [api, replaceRequest, onOpen, notify, english]);

  return (
    <div className={`${scopeClass} ${s.page} page-enter`} data-approved-theme="" dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <header className={s.pageHeader}>
        <div className={s.titleBlock}>
          <div className={s.headerIcon}><PackagePlus size={30} aria-hidden="true" /></div>
          <div>
            <h1 className={s.pageTitle}>{english ? 'Custom & Wholesale Requests' : 'الطلبات المخصصة وطلبات الجملة'}</h1>
            <p className={s.pageSubtitle}>
              {english
                ? 'Requests customers send from the site: custom orders, and quantities for organizations.'
                : 'طلبات يرسلها الزبائن من الموقع: طلبات مخصصة، وكميات للجهات والشركات.'}
            </p>
          </div>
        </div>
      </header>

      <RequestsBoard
        requests={requests}
        status={status}
        onRetry={retry}
        selectedId={status === 'ready' ? selectedId : null}
        onOpen={onOpen}
        onMarkUnread={markUnread}
        english={english}
        notify={notify}
        handlers={savingHandlers}
      />
    </div>
  );
}
