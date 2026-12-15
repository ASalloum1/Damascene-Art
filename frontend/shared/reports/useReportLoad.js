import { useEffect, useState } from 'react';

// Never show a previous period's totals under the newly selected dates.
export function useReportLoad(load, key, context) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, status: 'ready', data });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      console.error(`${context}: failed to load`, { status: error?.status });
      setResult({ key, status: 'error', error });
    });
    return () => controller.abort();
  }, [key, load, context]);

  return result?.key === key ? result : { status: 'loading' };
}
