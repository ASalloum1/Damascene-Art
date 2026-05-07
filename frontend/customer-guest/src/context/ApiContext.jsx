import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { API_CONFIG } from '../config/api.config.js';

const ApiContext = createContext(null);

export function ApiProvider({ children }) {
  const [selectedProductId, setSelectedProductId] = useState(null);

  // Prefer the login token when present, but also support the configured
  // fallback token. For local cross-origin dev we default to bearer-token
  // auth so CORS does not require credentialed-cookie support.
  const storedToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const bearerToken = storedToken || API_CONFIG.BEARER_TOKEN;

  const buildRequestInit = useCallback(
    ({
      includeAuth = false,
      includeCredentials = false,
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

      if (includeAuth && bearerToken && !headerNames.includes('authorization')) {
        nextHeaders.Authorization = `Bearer ${bearerToken}`;
      }

      const requestInit = {
        ...init,
        headers: nextHeaders,
      };

      if (includeCredentials) {
        requestInit.credentials = 'include';
      }

      return requestInit;
    },
    [bearerToken],
  );

  const apiConfig = useMemo(
    () => ({
      baseUrl: API_CONFIG.BASE_URL,
      bearerToken,
      endpoints: API_CONFIG.ENDPOINTS,
      selectedProductId,
      setSelectedProductId,
      buildRequestInit,
    }),
    [bearerToken, buildRequestInit, selectedProductId],
  );

  return <ApiContext.Provider value={apiConfig}>{children}</ApiContext.Provider>;
}

export function useApi() {
  const context = useContext(ApiContext);
  if (!context) {
    throw new Error('useApi must be used within ApiProvider');
  }
  return context;
}

export default ApiContext;
