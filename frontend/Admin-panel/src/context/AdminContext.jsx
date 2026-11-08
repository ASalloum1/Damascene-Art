import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, fetchProfile, login as apiLogin } from '../api/adminApi.js';
import {
  NotAdminError,
  SESSION_EXPIRED_EVENT,
  clearStoredSession,
  isAdminUser,
  readStoredToken,
  readStoredUser,
  storeSession,
} from '../utils/session.js';
import { AdminContext } from './adminContext.js';

// What the stored session allows before the server has answered.
function sessionFromStorage() {
  if (!readStoredToken()) {
    return { status: 'signed-out', notice: null, profile: null };
  }
  if (!isAdminUser(readStoredUser())) {
    return { status: 'signed-out', notice: 'forbidden', profile: null };
  }
  return { status: 'checking', notice: null, profile: null };
}

/**
 * Admin role guard and session. Nothing inside the panel renders until
 * GET /api/admin/profile succeeds with the stored token; the backend's
 * `actor:admin` middleware rejects any other account with 403.
 */
export function AdminProvider({ children }) {
  const [session, setSession] = useState(sessionFromStorage);

  // Confirm the stored session with the server.
  useEffect(() => {
    if (session.status !== 'checking') return undefined;

    const controller = new AbortController();
    fetchProfile({ signal: controller.signal })
      .then((data) => {
        setSession({ status: 'ready', notice: null, profile: data?.profile ?? null });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          setSession({
            status: 'signed-out',
            notice: error.status === 401 ? 'expired' : 'forbidden',
            profile: null,
          });
          return;
        }
        console.error('AdminProvider: profile check failed', error);
        setSession({ status: 'unreachable', notice: null, profile: null });
      });

    return () => controller.abort();
  }, [session.status]);

  // A 401/403 from any admin request, or a login/logout in another tab.
  useEffect(() => {
    function handleExpired(event) {
      setSession({
        status: 'signed-out',
        notice: event.detail?.reason || 'expired',
        profile: null,
      });
    }
    function handleStorage(event) {
      if (event.key === null || event.key === 'token' || event.key === 'user') {
        setSession(sessionFromStorage());
      }
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await apiLogin(email, password);
    // Do not keep a non-admin token: it would sign the storefront in as
    // that account without the person meaning to.
    if (!data?.token || !isAdminUser(data.user)) {
      throw new NotAdminError();
    }
    storeSession(data.token, data.user);
    setSession({ status: 'checking', notice: null, profile: null });
  }, []);

  // There is no logout route yet, so the token is only forgotten locally.
  // The next login of this account revokes it on the server.
  const logout = useCallback(() => {
    clearStoredSession();
    setSession({ status: 'signed-out', notice: null, profile: null });
  }, []);

  const retry = useCallback(() => {
    setSession(sessionFromStorage());
  }, []);

  const value = useMemo(
    () => ({ ...session, login, logout, retry }),
    [session, login, logout, retry],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}
