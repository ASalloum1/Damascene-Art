import { useEffect, useState } from 'react';
import { customerFetch } from '../../api/customerAuth.js';
import { useApi } from '../../context/apiContext.js';
import { customerErrorMessage, readCustomerResponse } from '../../utils/customerApi.js';

export async function loadSentRequests({ baseUrl, buildRequestInit }, signal) {
  const response = await customerFetch(
    `${baseUrl}/api/customers/special-orders`,
    buildRequestInit({ method: 'GET', signal }),
  );
  const data = await readCustomerResponse(response);
  const requests = data?.data?.special_orders;
  if (!Array.isArray(requests)) throw new Error('Missing special orders');
  return requests;
}

export function useSentRequests() {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ requests: [], loading: true, failed: false });

  const [attempt, setAttempt] = useState(0);
  const reload = () => {
    setState({ requests: [], loading: true, failed: false });
    setAttempt((current) => current + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const requests = await loadSentRequests({ baseUrl, buildRequestInit }, controller.signal);
        if (!controller.signal.aborted) setState({ requests, loading: false, failed: false });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('useSentRequests: special orders request failed', { status: error?.status });
        setState({ requests: [], loading: false, failed: true, error: customerErrorMessage(error) });
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, attempt]);

  return { ...state, reload };
}
