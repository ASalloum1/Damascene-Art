// The admin's requests log («السجلّ», spec #245, #263): loads the period from the server and
// shows it in round 3's L2 log (log/RequestsLog3.jsx, ported verbatim in round 5), through the
// thin mapping in log/fromLogApi.js. A request shows in each period where something happened to
// it (owner, 12 Dec 2026); each row opens its request.

import { useEffect, useState } from 'react';
import { ListState } from './RequestParts.jsx';
import RequestsLog3 from './log/RequestsLog3.jsx';
import { fromLogApi } from './log/fromLogApi.js';
import s from './log/LogParts.module.css';

/**
 * @param api `{ log(period, { signal }) → the log payload }`
 * @param periodKey the period in the URL, or null for the current month
 * @param onPeriod `(key)` shows another period
 * @param onOpen `(id)` opens a request's page
 * @param end the page's actions, beside the period's name
 */
export default function RequestsLog({ api, periodKey, onPeriod, onOpen, end, english }) {
  const [reloadKey, setReloadKey] = useState(0);
  // The last answer and the load it answers: until the current load answers, the page
  // is loading and keeps showing the previous period.
  const loadKey = `${periodKey ?? ''}:${reloadKey}`;
  const [result, setResult] = useState({ key: null, status: 'loading', data: null });
  const state = result.key === loadKey ? result : { status: 'loading', data: result.data };

  useEffect(() => {
    const controller = new AbortController();
    api.log(periodKey, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ key: loadKey, status: 'ready', data });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('RequestsLog.load: failed to load the requests log', { period: periodKey, status: error?.status });
        setResult({ key: loadKey, status: 'error', data: null, error });
      });
    return () => controller.abort();
  }, [api, periodKey, loadKey]);

  if (!state.data) {
    return (
      <>
        {end}
        <div className={s.statePanel}>
          <ListState status={state.status === 'error' ? 'error' : 'loading'} error={state.error} english={english} onRetry={() => setReloadKey((k) => k + 1)} rows={5} />
        </div>
      </>
    );
  }

  return <RequestsLog3 log={fromLogApi(state.data, { english, onOpen })} onPeriod={onPeriod} end={end} />;
}
