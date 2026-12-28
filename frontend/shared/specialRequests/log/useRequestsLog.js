import { useEffect, useMemo, useState } from 'react';
import { fromLogApi } from './fromLogApi.js';

/**
 * The period of the log that is open: `{ status, error, log }`. The period before it stays until the next one answers.
 *
 * @param api `{ log(period, { signal }) → the log payload }`
 * @param {string | null} periodKey — null for the current month; `undefined` while the log is not on the page
 * @param {number} version — a new one loads it again
 */
export function useRequestsLog(api, periodKey, version) {
  const [result, setResult] = useState({ key: null, status: 'loading', data: null });
  const loadKey = `${periodKey}:${version}`;

  useEffect(() => {
    if (periodKey === undefined) return undefined;
    const controller = new AbortController();
    api.log(periodKey, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key: loadKey, status: 'ready', data });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('useRequestsLog.load: failed to load the requests log', { period: periodKey, status: error?.status });
        setResult({ key: loadKey, status: 'error', data: null, error });
      });
    return () => controller.abort();
  }, [api, periodKey, loadKey]);

  const { data } = result;
  const log = useMemo(() => (data ? fromLogApi(data) : null), [data]);
  return { status: result.key === loadKey ? result.status : 'loading', error: result.error, log };
}
