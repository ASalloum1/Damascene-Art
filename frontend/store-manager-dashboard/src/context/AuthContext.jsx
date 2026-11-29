import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { staffIdentityKey } from '../../../shared/staffAuth.mjs';
import { staffHome } from '../../../shared/staffNavigation.mjs';
import {
  isOnlineManager,
  isStoreManager,
  onlineManagerApi,
  storeApi,
} from '../utils/storeApi.js';

// ── Context ──────────────────────────────────────────────────────────
const AuthContext = createContext(null);

/**
 * useAuth — returns current auth state.
 *
 * Shape: { user, token, isLoading, error, storeId, storeName }
 *   user:    { id, fullName, email, storeId, storeName, avatarPath }
 *   token:   always empty; requests use the staff cookie session
 *
 * AuthProvider only renders its children once the staff profile has loaded.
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

// ── Cookie session provider ──────────────────────────────────────────
function CookieAuthProvider({ children }) {
  const identity = useSyncExternalStore(staffSession.subscribe, staffSession.snapshot);
  const [profileState, setProfileState] = useState({ identityKey: null, user: null, error: null });
  const identityKey = staffIdentityKey(identity.user);
  const hasCurrentProfile = profileState.identityKey === identityKey && Boolean(profileState.user) && !profileState.error;
  useEffect(() => { staffSession.check(); }, []);
  useEffect(() => {
    if (identity.status !== 'ready' || !isStoreManager(identity.user) || hasCurrentProfile) return undefined;
    const controller = new AbortController();
    const profileRequest = isOnlineManager(identity.user) ? onlineManagerApi.profile : storeApi.profile;
    profileRequest(null, controller.signal)
      .then((data) => {
        const user = toUser(data.profile);
        if ((identity.user.actor_profile_id != null && String(data.profile.store_manager_id) !== String(identity.user.actor_profile_id))
          || (identity.user.store_id != null && String(user.storeId) !== String(identity.user.store_id))) {
          throw Object.assign(new Error('The staff profile changed during session validation.'), { status: 403 });
        }
        setProfileState({ identityKey, user, error: null });
      })
      .catch((error) => { if (!controller.signal.aborted) setProfileState({ identityKey, user: null, error }); });
    return () => controller.abort();
  }, [identity.user, identityKey, identity.status, hasCurrentProfile]);
  const logout = useCallback(async () => {
    const response = await staffSession.logout();
    if (response.ok || response.status === 401) window.location.replace('/staff/login');
  }, []);
  const user = profileState.identityKey === identityKey ? profileState.user : null;
  const value = useMemo(() => ({ user, token: '', isLoading: !user, error: profileState.error, storeId: user?.storeId ?? null, storeName: user?.storeName ?? '', logout }), [user, profileState.error, logout]);
  if (identity.status === 'checking') return <div role="status">جارٍ التحقق من الجلسة...</div>;
  if (identity.status === 'unavailable') return <div role="alert">تعذّر التحقق من الجلسة، حاول تحديث الصفحة.</div>;
  if (!identity.user) return <StaffLoginRedirect />;
  if (!isStoreManager(identity.user)) return <main><h1>لا تملك صلاحية الوصول لهذه الصفحة</h1>{import.meta.env.BASE_URL === '/' && !import.meta.env.VITE_STANDALONE_ADMIN_PORT ? <p>لوحة دورك غير متاحة حالياً.</p> : <a href={staffHome('admin', window.location, { admin: import.meta.env.VITE_STANDALONE_ADMIN_PORT })}>العودة إلى الرئيسية</a>}</main>;
  if (!user) return <div role={profileState.error ? 'alert' : 'status'}>{profileState.error ? 'تعذّر تحميل بيانات مدير المتجر، حاول تحديث الصفحة' : 'جاري تحميل لوحة مدير المتجر...'}</div>;
  const visible = identity.status === 'ready';
  return (
    <AuthContext.Provider value={value}>
      <div hidden={!visible} inert={!visible} aria-hidden={!visible}>
        {children}
      </div>
      {!visible ? <div role="status">جارٍ التحقق من الجلسة...</div> : null}
    </AuthContext.Provider>
  );
}

function StaffLoginRedirect() {
  useEffect(() => {
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.replace(`/staff/login?${new URLSearchParams({ next })}`);
  }, []);
  return <div role="status">جارٍ التحويل إلى تسجيل الدخول...</div>;
}

export function AuthProvider({ children }) {
  return <CookieAuthProvider>{children}</CookieAuthProvider>;
}

export default AuthProvider;
