import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { staffSessionPreview } from '../config/index.js';
import {
  clearStoredSession,
  isAuthError,
  onlineManagerApi,
  redirectToLogin,
  storeApi,
} from '../utils/storeApi.js';

// Ported from the archived integration attempt and narrowed: AuthContext now
// owns the session and profile, so this context only binds the store-manager
// API to the current token and handles an expired session in one place.
const StoreManagerContext = createContext(null);

export function StoreManagerProvider({ children }) {
  const { token, user, logout: sessionLogout } = useAuth();
  const role = user?.role;

  const logout = useCallback(() => {
    if (staffSessionPreview) return sessionLogout();
    clearStoredSession();
    redirectToLogin();
  }, [sessionLogout]);

  // request('products', signal) or request('updateProduct', id, body):
  // the token is added in front of the other arguments.
  const request = useCallback(
    async (endpoint, ...args) => {
      try {
        const api = role === 'online-manager' ? onlineManagerApi : storeApi;
        return await api[endpoint](token, ...args);
      } catch (err) {
        if (isAuthError(err) && !staffSessionPreview) logout();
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
  const [state, setState] = useState({ data: null, error: null, isLoading: true });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    request(endpoint, controller.signal)
      .then((data) => setState({ data, error: null, isLoading: false }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        console.error(`useStoreResource: failed to load ${endpoint}`, {
          status: err?.status,
          message: err?.message,
        });
        setState({ data: null, error: err, isLoading: false });
      });
    return () => controller.abort();
  }, [request, endpoint, version]);

  return useMemo(() => ({ ...state, refresh }), [state, refresh]);
}

export default StoreManagerContext;
