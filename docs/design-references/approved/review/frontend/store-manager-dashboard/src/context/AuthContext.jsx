import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearStoredSession,
  isAuthError,
  isStoreManager,
  readStoredToken,
  readStoredUser,
  redirectToLogin,
  storeApi,
} from '../utils/storeApi.js';

// ── Context ──────────────────────────────────────────────────────────
const AuthContext = createContext(null);

/**
 * useAuth — returns current auth state.
 *
 * Shape: { user, token, isLoading, error, storeId, storeName }
 *   user:    { id, fullName, email, storeId, storeName, avatarPath }
 *   token:   string
 *
 * AuthProvider only renders its children once the profile has loaded, so
 * consumers can rely on `user` and `token` being set.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function PrototypeAuthProvider({ children }) {
  const value = {
    user: {
      id: 'prototype-manager',
      fullName: 'مدير المتاجر',
      email: 'review-prototype@example.test',
      storeId: null,
      storeName: 'الميدان',
      avatarPath: null,
    },
    token: null,
    isLoading: false,
    error: null,
    storeId: null,
    storeName: 'الميدان',
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function toUser(profile) {
  return {
    id: profile.id,
    fullName: profile.full_name || `${profile.first_name || ''} ${profile.last_name || ''}`.trim(),
    email: profile.email,
    storeId: profile.store ? profile.store.id : null,
    storeName: profile.store ? profile.store.name : '',
    avatarPath: null,
  };
}

// ── Provider ─────────────────────────────────────────────────────────
export function AuthProvider({ children }) {
  // Read once: the token is written by the customer-site login.
  const [token] = useState(() => readStoredToken());
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!token || !isStoreManager(readStoredUser())) {
      redirectToLogin();
      return undefined;
    }

    const controller = new AbortController();

    storeApi
      .profile(token, controller.signal)
      .then((data) => {
        if (!data?.profile) throw new Error('Profile response has no profile');
        setUser(toUser(data.profile));
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        if (isAuthError(err)) {
          clearStoredSession();
          redirectToLogin();
          return;
        }
        console.error('AuthProvider: failed to load store-manager profile', {
          status: err?.status,
          message: err?.message,
        });
        setError(err?.message || 'Failed to load profile');
      });

    return () => controller.abort();
  }, [token]);

  const value = useMemo(
    () => ({
      user,
      token,
      isLoading: !user && !error,
      error,
      storeId: user ? user.storeId : null,
      storeName: user ? user.storeName : '',
    }),
    [user, token, error],
  );

  if (!user) {
    return (
      <div role="status" style={{ padding: '48px', textAlign: 'center' }}>
        {error ? 'تعذّر تحميل بيانات مدير المتجر، حاول تحديث الصفحة' : 'جاري تحميل لوحة مدير المتجر...'}
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthProvider;
