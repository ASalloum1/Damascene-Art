import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import {
  isAuthError,
  onlineManagerApi,
  storeApi,
} from '../utils/storeApi.js';

// AuthContext owns the staff cookie session and profile. This context binds
// the API by role and ends the session after an authentication failure.
const StoreManagerContext = createContext(null);

export function StoreManagerProvider({ children }) {
  const { token, user, logout: sessionLogout } = useAuth();
  const role = user?.role;

  const logout = useCallback(() => {
    return sessionLogout();
  }, [sessionLogout]);

  // request('products', signal) or request('updateOrderStatus', id, status).
  const request = useCallback(
    async (endpoint, ...args) => {
      try {
        const api = role === 'online-manager' ? onlineManagerApi : storeApi;
        return await api[endpoint](token, ...args);
      } catch (err) {
        if (isAuthError(err)) logout();
        throw err;
      }
    },
    [token, role, logout],
  );

  const value = useMemo(() => ({ request, logout }), [request, logout]);

  return <StoreManagerContext.Provider value={value}>{children}</StoreManagerContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStoreManager() {
  const ctx = useContext(StoreManagerContext);
  if (!ctx) throw new Error('useStoreManager must be used within StoreManagerProvider');
  return ctx;
}

/**
 * useStoreResource — loads one store-manager endpoint on mount.
 *
 * @param {'dashboard'|'products'|'productRequests'|'orders'} endpoint  key of storeApi
 * @returns {{ data: object|null, error: Error|null, isLoading: boolean, refresh: () => void }}
 *   refresh() reloads from the server; the previous data stays on screen
 *   until the new response arrives.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useStoreResource(endpoint) {
  const { request } = useStoreManager();
  const [state, setState] = useState({ requestRef: request, endpoint, data: null, error: null, isLoading: true });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    request(endpoint, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ requestRef: request, endpoint, data, error: null, isLoading: false });
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        console.error(`useStoreResource: failed to load ${endpoint}`, {
          status: err?.status,
          message: err?.message,
        });
        setState((prev) => ({
          requestRef: request,
          endpoint,
          data: prev.requestRef === request && prev.endpoint === endpoint ? prev.data : null,
          error: err,
          isLoading: false,
        }));
      });
    return () => controller.abort();
  }, [request, endpoint, version]);

  const isCurrent = state.requestRef === request && state.endpoint === endpoint;
  return useMemo(() => ({
    data: isCurrent ? state.data : null,
    error: isCurrent ? state.error : null,
    isLoading: isCurrent ? state.isLoading : true,
    refresh,
  }), [isCurrent, state.data, state.error, state.isLoading, refresh]);
}

export default StoreManagerContext;
