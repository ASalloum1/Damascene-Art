import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { API_CONFIG } from '../config/api.config.js';
import { ApiContext } from './apiContext.js';
import { checkCustomerSession, customerFetch, customerSessionSnapshot, subscribeCustomerSession } from '../api/customerAuth.js';

export function ApiProvider({ children }) {
  const [selectedProductId, setSelectedProductId] = useState(null);

  const session = useSyncExternalStore(subscribeCustomerSession, customerSessionSnapshot, customerSessionSnapshot);

  useEffect(() => {
    checkCustomerSession();
    const recheck = () => { if (document.visibilityState === 'visible') checkCustomerSession(); };
    const onStorage = (event) => { if (event.key === 'damascene-customer-session-event') recheck(); };
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('damascene-customer-session') : null;
    if (channel) channel.onmessage = recheck;
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      channel?.close();
      window.removeEventListener('focus', recheck);
      window.removeEventListener('pageshow', recheck);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);

  const buildRequestInit = useCallback(
    ({
      headers = {},
      contentType = 'application/json',
      ...init
    } = {}) => {
      const nextHeaders = {
        'ngrok-skip-browser-warning': 'true',
        ...headers,
      };
      const headerNames = Object.keys(nextHeaders).map((name) => name.toLowerCase());

      if (contentType && !headerNames.includes('content-type')) {
        nextHeaders['Content-Type'] = contentType;
      }

      return {
        ...init,
        headers: nextHeaders,
      };
    },
    [],
  );

  const apiConfig = useMemo(
    () => ({
      baseUrl: API_CONFIG.BASE_URL,
      customerFetch,
      session,
      endpoints: API_CONFIG.ENDPOINTS,
      selectedProductId,
      setSelectedProductId,
      buildRequestInit,
    }),
    [buildRequestInit, selectedProductId, session],
  );

  return <ApiContext.Provider value={apiConfig}>{children}</ApiContext.Provider>;
}
