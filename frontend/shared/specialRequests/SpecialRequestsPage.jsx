// The admin's «الطلبات المخصصة والجملة» page (#245, #404): the board by whose turn it is (prototype round 4) and the log, in
// tabs. The request in `?request=` opens beside either of them, and is marked read on opening.

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { countWords } from '../countWords.mjs';
import PageHead from '../staffShell/PageHead.jsx';
import PageTabs from '../ui/PageTabs.jsx';
import { SPECIAL_REQUESTS_REFRESH, SPECIAL_REQUESTS_UPDATED } from './events.js';
import { useRequestsLog } from './log/useRequestsLog.js';
import RequestDialog from './RequestDialogs.jsx';
import RequestPanel from './RequestPanel.jsx';
import { useRequestActions } from './RequestParts.jsx';
import RequestsBoard from './RequestsBoard.jsx';
import RequestsLog from './RequestsLog.jsx';
import {
  BOARD_HELP, LANES, attentionCount, countRequests, filterRequests, fromApi, isRefusedMove, laneOf, laneRequests, leftRequests, onBoard, requestKind,
} from './requestsModel.js';
import s from './SpecialRequestsPage.module.css';

const MOVED_MS = 2400;

function announce(requests) {
  window.dispatchEvent(new CustomEvent(SPECIAL_REQUESTS_UPDATED, { detail: { attention: attentionCount(requests) } }));
}

/**
 * @param api `{ list({ signal }), setRead(id, read), log(period, { signal }) }`
 * @param view 'board' | 'log'
 * @param periodKey the log's period (`?period=`), or null for the current month
 * @param selectedId the request in `?request=`, or null
 * @param filters `{ search, type, turn }`, the board's filters in the URL
 * @param onChange `({ view?, period?, request?, search?, type?, turn? }, { step? })` puts changed ones in the URL; with
 *   `step` the browser's Back returns from there
 * @param notify the host app's toast
 * @param handlers the saves the board can make (see useRequestActions). A save resolves to
 *   `{ request }`, which replaces the request on the board; a refused move reloads the list.
 */
export default function SpecialRequestsPage({ api, view = 'board', periodKey = null, selectedId = null, filters, onChange, notify, handlers }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [requests, setRequests] = useState([]);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState(null);
  const [version, setVersion] = useState(0);
  // The ages on the cards count from the last load.
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState(null);
  // The requests that left the board from here, each with a notice saying where they went.
  const [departed, setDeparted] = useState([]);
  const [movedId, setMovedId] = useState(null);
  // Requests that were new when they were opened here: reading one must not move its card away.
  const [held, setHeld] = useState(() => new Set());
  const inLog = view === 'log';
  const { status: logStatus, error: logError, log } = useRequestsLog(api, inLog ? periodKey : undefined, version);

  const listed = selectedId ? requests.find((request) => request.id === selectedId) : null;
  const active = listed ?? (inLog && selectedId ? log?.rows.find((event) => event.request.id === selectedId)?.request : null) ?? null;
  // A notification can name a request sent after the list loaded: that id makes the list load once more.
  const missingId = status === 'ready' && selectedId && !listed ? selectedId : null;

  const reload = useCallback(() => setVersion((key) => key + 1), []);
  // How many saves were answered so far: a list asked for before one of them holds a request as it was.
  const saves = useRef(0);
  const sayMissing = useEffectEvent((id) => {
    notify?.({ type: 'error', message: english ? `There is no request #${id}.` : `لا يوجد طلب برقم #${id}.` });
    onChange({ request: null });
  });

  useEffect(() => {
    const controller = new AbortController();
    const before = saves.current;
    api.list({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (saves.current !== before) {
          reload();
          return;
        }
        const loaded = (data?.requests ?? []).map(fromApi);
        setRequests(loaded);
        setNow(Date.now());
        setStatus('ready');
        if (missingId && !loaded.some(({ id }) => id === missingId)) sayMissing(missingId);
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('SpecialRequestsPage.load: failed to load special requests', { status: error?.status });
        setLoadError(error);
        setStatus('error');
      });
    return () => controller.abort();
  }, [api, version, missingId, reload]);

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
    saves.current += 1;
    const updated = data?.request ? fromApi(data.request) : fallback;
    setRequests((list) => list.map((item) => (item.id === id ? { ...item, ...updated } : item)));
  }, []);

  // Opening a request marks it read (and, on the server, a new one moves to «قيد المعالجة»), except while the one just
  // marked unread is still closing.
  const leavingUnread = useRef(null);
  const activeId = listed?.id ?? null;
  const activeUnread = Boolean(listed?.unread);
  const activeNew = listed?.status === 'new';
  useEffect(() => {
    if (!activeId) leavingUnread.current = null;
    if (!activeId || !activeUnread || leavingUnread.current === activeId) return;
    api.setRead(activeId, true)
      .then((data) => {
        if (activeNew) setHeld((before) => new Set(before).add(activeId));
        replaceRequest(activeId, data, { unread: false });
      })
      .catch((error) => {
        console.error('SpecialRequestsPage.markRead: failed to mark the request read', { requestId: activeId, status: error?.status });
      });
  }, [api, activeId, activeUnread, activeNew, replaceRequest]);

  // Every save that answers with the request replaces it on the board. A move the request's stage
  // no longer allows (another tab moved it) reloads the list, so the stale button goes away.
  const savingHandlers = useMemo(() => {
    if (!handlers) return handlers;
    const wrapped = {};
    for (const [name, save] of Object.entries(handlers)) {
      wrapped[name] = typeof save !== 'function' ? save : async (request, ...args) => {
        try {
          const data = await save(request, ...args);
          if (data?.request) {
            replaceRequest(request.id, data);
            // The open period of the log holds the same request.
            if (inLog) reload();
          }
          return data;
        } catch (error) {
          if (isRefusedMove(error)) reload();
          throw error;
        }
      };
    }
    return wrapped;
  }, [handlers, replaceRequest, reload, inLog]);
  const actions = useRequestActions({ handlers: savingHandlers, notify, english });

  const { search, type } = filters;
  const board = useMemo(() => requests.filter(onBoard), [requests]);
  const counts = useMemo(() => countRequests(board), [board]);
  const lanes = useMemo(() => {
    const visible = filterRequests(board, { type, search });
    return LANES.map((lane) => ({ lane, items: laneRequests(visible, lane, held), empty: counts[lane] === 0 }));
  }, [board, counts, type, search, held]);

  const left = useMemo(() => leftRequests(requests, { type, search }), [requests, type, search]);

  // ‹ and › go through the column the request was opened from: once its price is sent, the next one to price follows.
  const [column, setColumn] = useState({ id: null, lane: null });
  if (column.id !== (active?.id ?? null)) setColumn({ id: active?.id ?? null, lane: active ? laneOf(active) : null });
  // In the log they go down its two tables as they stand on the page.
  const logRows = useMemo(() => [...new Set([...(log?.money ?? []), ...(log?.endings ?? [])].map((event) => event.request.id))].map((id) => ({ id })), [log]);
  const rows = inLog ? logRows : lanes.find(({ lane }) => lane === column.lane)?.items ?? left;

  const open = useCallback((request) => onChange({ request }), [onChange]);
  const showLog = useCallback(() => onChange({ view: 'log', period: null, request: null }, { step: true }), [onChange]);

  const markUnread = async (request) => {
    leavingUnread.current = request.id;
    open(null);
    try {
      replaceRequest(request.id, await api.setRead(request.id, false), { unread: true });
    } catch (error) {
      console.error('SpecialRequestsPage.markUnread: failed to mark the request unread', { requestId: request.id, status: error?.status });
      notify?.({ type: 'error', message: english ? 'The request was not marked unread. Try again.' : 'لم يُحدَّد الطلب كغير مقروء. أعد المحاولة.' });
    }
  };

  // What the open panel already shows needs no notice under it.
  function saved(request, kind) {
    if (active) return;
    if (kind === 'deliver') {
      setDeparted((list) => [{ id: request.id, kind: requestKind(request) }, ...list.filter(({ id }) => id !== request.id)]);
      return;
    }
    setMovedId(request.id);
    window.setTimeout(() => setMovedId((id) => (id === request.id ? null : id)), MOVED_MS);
  }

  // A window opened over a request goes with it: the browser's Back closes both.
  const openDialog = (kind, request) => setDialog({ kind, id: request.id, over: active?.id ?? null });
  if (dialog?.over && dialog.over !== active?.id) setDialog(null);
  const dialogRequest = dialog ? requests.find(({ id }) => id === dialog.id) ?? active : null;

  return (
    <>
      <PageHead help={BOARD_HELP[english ? 'en' : 'ar'].map((line) => <span key={line} className={s.helpLine}>{line}</span>)} />
      <PageTabs
        name="requests"
        label={english ? 'View' : 'العرض'}
        english={english}
        active={inLog ? 'log' : 'board'}
        onSelect={(next) => onChange({ view: next, period: null, request: null })}
        tabs={[
          { id: 'board', ar: 'اللوحة', en: 'Board', count: status === 'ready' ? counts.all : '—', countLabel: status === 'ready' ? countWords('request', counts.all, english ? 'en' : 'ar') : undefined },
          { id: 'log', ar: 'السجلّ', en: 'Log' },
        ]}
      >
        {inLog ? (
          <RequestsLog status={logStatus} error={logError} log={log} selectedId={selectedId} onPeriod={(period) => onChange({ period })} onOpen={open} onRetry={reload} english={english} />
        ) : (
          <RequestsBoard
            status={status} loadError={loadError} onRetry={retry} lanes={lanes} left={left} counts={counts} filters={filters} onFilters={onChange} selectedId={selectedId}
            departed={departed} onDismiss={(gone) => setDeparted((list) => list.filter(({ id }) => id !== gone))} movedId={movedId} now={now}
            actions={actions} onDialog={openDialog} onShip={async (request) => { if (await actions.advance(request, 'shipped')) saved(request, 'ship'); }} onOpen={open} onShowLog={showLog} english={english}
          />
        )}
      </PageTabs>

      {active ? (
        <RequestPanel
          request={active} rows={rows} english={english} actions={actions} suspended={Boolean(dialogRequest)}
          onDialog={openDialog} onSelect={open} onClose={() => open(null)} onMarkUnread={markUnread} onShowLog={inLog ? undefined : showLog}
        />
      ) : null}
      <RequestDialog kind={dialog?.kind} request={dialogRequest} english={english} actions={actions} onClose={() => setDialog(null)} onSaved={saved} />
    </>
  );
}
