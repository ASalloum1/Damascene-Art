// PROTOTYPE ONLY (#265). Loads one report resource for a variant and exposes the
// state the owner can force from the switcher (?state=loading|empty|error).
import { useEffect, useState } from 'react';
import { usePrototypeState } from './prototypeParams.js';

/**
 * @param {(signal: AbortSignal) => Promise<any>} load  called again whenever `key` changes
 * @param {string} key  identifies the request (filters + revision)
 * @param {any} emptyData  the data shape shown for the forced empty state
 * @param {string} context  function name for the error log
 */
export function useReportLoad(load, key, emptyData, context) {
  const forced = usePrototypeState();
  const [result, setResult] = useState({ key: '', status: 'loading', data: null, error: null });

  useEffect(() => {
    if (forced) return undefined;
    const controller = new AbortController();
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, status: 'ready', data, error: null });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      console.error(`${context}: failed to load`, { status: error?.status, message: error?.message });
      setResult({ key, status: 'error', data: null, error });
    });
    return () => controller.abort();
    // `load` is rebuilt every render by the callers; `key` names the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, forced]);

  if (forced === 'loading') return { status: 'loading', data: null, error: null };
  if (forced === 'error') return { status: 'error', data: null, error: { status: 500 } };
  if (forced === 'empty') return { status: 'ready', data: emptyData, error: null };
  if (result.key !== key) return { status: 'loading', data: result.data, error: null, stale: true };
  return result;
}
