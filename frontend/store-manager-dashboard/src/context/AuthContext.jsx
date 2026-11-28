import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import StaffLoginForm from '../../../shared/StaffLoginForm.jsx';
import { staffHome } from '../../../shared/staffNavigation.mjs';
import { staffSessionPreview } from '../config/index.js';
import {
  clearStoredSession,
  isOnlineManager,
  isAuthError,
  isStoreManager,
  onlineManagerApi,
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

function toUser(profile) {
  return {
    id: profile.id,
    fullName: profile.full_name || `${profile.first_name || ''} ${profile.last_name || ''}`.trim(),
    email: profile.email,
    role: profile.role || 'store-manager',
    storeId: profile.store ? profile.store.id : null,
    storeName: profile.store ? profile.store.name : '',
    avatarPath: null,
  };
}

// ── Provider ─────────────────────────────────────────────────────────
function LegacyAuthProvider({ children }) {
  // Read once: the token is written by the customer-site login.
  const [token] = useState(() => readStoredToken());
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const storedUser = readStoredUser();
    if (!token || !isStoreManager(storedUser)) {
      redirectToLogin();
      return undefined;
    }

    const controller = new AbortController();
    const profileRequest = isOnlineManager(storedUser)
      ? onlineManagerApi.profile
      : storeApi.profile;

    profileRequest(token, controller.signal)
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

function CookieAuthProvider({ children }) {
  const identity = useSyncExternalStore(staffSession.subscribe, staffSession.snapshot);
  const [profileState, setProfileState] = useState({ userId: null, user: null, error: null });
  useEffect(() => { staffSession.check(); }, []);
  useEffect(() => {
    if (identity.status !== 'ready' || !isStoreManager(identity.user)) return undefined;
    const controller = new AbortController();
    const profileRequest = isOnlineManager(identity.user) ? onlineManagerApi.profile : storeApi.profile;
    profileRequest(null, controller.signal)
      .then((data) => setProfileState({ userId: identity.user.id, user: toUser(data.profile), error: null }))
      .catch((error) => { if (!controller.signal.aborted) setProfileState({ userId: identity.user.id, user: null, error }); });
    return () => controller.abort();
  }, [identity.user, identity.status]);
  const logout = useCallback(async () => {
    const response = await staffSession.logout();
    if (response.ok || response.status === 401) window.location.replace(import.meta.env.BASE_URL === '/' ? '/' : '/staff/login');
  }, []);
  const user = profileState.userId === identity.user?.id ? profileState.user : null;
  const value = useMemo(() => ({ user, token: '', isLoading: !user, error: profileState.error, storeId: user?.storeId ?? null, storeName: user?.storeName ?? '', logout }), [user, profileState.error, logout]);
  if (identity.status === 'checking') return <div role="status">جارٍ التحقق من الجلسة...</div>;
  if (identity.status === 'unavailable') return <div role="alert">تعذّر التحقق من الجلسة، حاول تحديث الصفحة.</div>;
  if (!identity.user) return import.meta.env.BASE_URL === '/' ? <main><StaffLoginForm standaloneRole="store" /></main> : <StaffLoginRedirect />;
  if (!isStoreManager(identity.user)) return <main><h1>لا تملك صلاحية الوصول لهذه الصفحة</h1>{import.meta.env.BASE_URL === '/' && !import.meta.env.VITE_STANDALONE_ADMIN_PORT ? <p>لوحة دورك غير متاحة حالياً.</p> : <a href={staffHome('admin', window.location, { admin: import.meta.env.VITE_STANDALONE_ADMIN_PORT })}>العودة إلى الرئيسية</a>}</main>;
  if (!user) return <div role={profileState.error ? 'alert' : 'status'}>{profileState.error ? 'تعذّر تحميل بيانات مدير المتجر، حاول تحديث الصفحة' : 'جاري تحميل لوحة مدير المتجر...'}</div>;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function StaffLoginRedirect() {
  useEffect(() => {
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.replace(`/staff/login?${new URLSearchParams({ next })}`);
  }, []);
  return <div role="status">جارٍ التحويل إلى تسجيل الدخول...</div>;
}

export function AuthProvider({ children }) {
  return staffSessionPreview ? <CookieAuthProvider>{children}</CookieAuthProvider> : <LegacyAuthProvider>{children}</LegacyAuthProvider>;
}

export default AuthProvider;
