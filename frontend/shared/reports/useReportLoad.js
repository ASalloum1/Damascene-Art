import { useEffect, useState } from 'react';

/**
 * Loads a report for a key. While another key loads there is no data, so a page cannot show the old totals under the new
 * dates by mistake. `last` is what stood there before, for a page that says itself which days its figures belong to.
 */
export function useReportLoad(load, key, context, { keepLastOnError = false } = {}) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, status: 'ready', data });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      console.error(`${context}: failed to load`, { status: error?.status });
      const retryable = keepLastOnError && ![401, 403].includes(error?.status);
      setResult(previous => ({
        key, status: 'error', error,
        last: retryable ? previous?.data ?? previous?.last : undefined,
      }));
    });
    return () => controller.abort();
  }, [key, load, context, keepLastOnError]);

  return result?.key === key ? result : { status: 'loading', last: result?.data ?? result?.last };
}
