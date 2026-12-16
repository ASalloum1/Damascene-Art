import { useEffect, useState } from 'react';
import { customerFetch } from '../../api/customerAuth.js';
import { useApi } from '../../context/apiContext.js';

export function useSentRequests() {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ requests: [], loading: true, failed: false });

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await customerFetch(
          `${baseUrl}/api/customers/special-orders`,
          buildRequestInit({ method: 'GET', signal: controller.signal }),
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json().catch(() => ({}));
        // { data: { special_orders: [...] } }, newest first.
        const requests = Array.isArray(data?.data?.special_orders) ? data.data.special_orders : [];
        setState({ requests, loading: false, failed: false });
      } catch (error) {
        if (error.name === 'AbortError') return;
        console.error('useSentRequests: special orders request failed', error);
        setState({ requests: [], loading: false, failed: true });
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  return state;
}
