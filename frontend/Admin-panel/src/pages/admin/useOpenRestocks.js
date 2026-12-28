import { useEffect, useState } from 'react';
import { openRestocks } from '../../../../shared/openRestock.mjs';
import { fetchProductRequests } from '../../api/adminApi.js';

/** What the shops asked for and has not come yet, by product. Without it the lists still work, so a failure only leaves the line out. */
export default function useOpenRestocks(reloadKey) {
  const [requested, setRequested] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchProductRequests({ state: 'open' }, controller.signal)
      .then((data) => setRequested(openRestocks(data?.requests)))
      .catch((error) => {
        if (!controller.signal.aborted) console.error('useOpenRestocks: product requests failed', { status: error?.status, message: error?.message });
      });
    return () => controller.abort();
  }, [reloadKey]);
  return requested;
}
