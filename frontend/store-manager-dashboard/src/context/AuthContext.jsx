import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { staffIdentityKey } from '../../../shared/staffAuth.mjs';
import { staffHome } from '../../../shared/staffNavigation.mjs';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { disconnectStaffEcho } from '../utils/staffEcho.js';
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
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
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
  // The live connection closes only once the server ended the session (#243). `false` tells the
  // header the sign-out failed and the session, with its live updates, is still open.
  const logout = useCallback(async () => {
    try {
      const response = await staffSession.logout();
      if (response.ok || response.status === 401) {
        disconnectStaffEcho();
        window.location.replace('/staff/login');
        return true;
      }
      console.error('CookieAuthProvider.logout: sign-out refused', { status: response.status });
    } catch (error) {
      console.error('CookieAuthProvider.logout: sign-out request failed', { status: error?.status });
    }
    return false;
  }, []);
  // A saved profile replaces the loaded one, so the header shows the new name at once.
  const replaceProfile = useCallback((profile) => {
    setProfileState((state) => (state.identityKey === identityKey && state.user && profile
      ? { ...state, user: toUser(profile) }
      : state));
  }, [identityKey]);
  const user = useMemo(() => {
    if (profileState.identityKey !== identityKey || !profileState.user) return null;
    return {
      ...profileState.user,
      broadcastChannelKey: identity.user?.broadcast_channel_key ?? null,
    };
  }, [profileState.identityKey, profileState.user, identityKey, identity.user?.broadcast_channel_key]);
  const value = useMemo(() => ({ user, token: '', isLoading: !user, error: profileState.error, storeId: user?.storeId ?? null, storeName: user?.storeName ?? '', logout, replaceProfile }), [user, profileState.error, logout, replaceProfile]);
  if (identity.status === 'checking') {
    return (
      <div className="auth-state auth-theme-surface" lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
        <div className="auth-state__card auth-theme-card" role="status">
          <AuthPreferenceControls />
          <p>{english ? 'Checking your session...' : 'جارٍ التحقق من الجلسة...'}</p>
        </div>
      </div>
    );
  }
  if (identity.status === 'unavailable') {
    return (
      <div className="auth-state auth-theme-surface" lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
        <div className="auth-state__card auth-theme-card" role="alert">
          <AuthPreferenceControls />
          <p>{english ? 'Could not verify your session. Try again.' : 'تعذّر التحقق من الجلسة، حاول تحديث الصفحة.'}</p>
          <button type="button" onClick={() => staffSession.check()}>{english ? 'Try again' : 'إعادة المحاولة'}</button>
        </div>
      </div>
    );
  }
  if (!identity.user) return <StaffLoginRedirect />;
  if (!isStoreManager(identity.user)) {
    return (
      <main className="auth-state auth-theme-surface" lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
        <div className="auth-state__card auth-theme-card">
          <AuthPreferenceControls />
          <h1 className="auth-theme-title">{english ? 'You do not have permission to view this page' : 'لا تملك صلاحية الوصول لهذه الصفحة'}</h1>
          {import.meta.env.BASE_URL === '/' && !import.meta.env.VITE_STANDALONE_ADMIN_PORT
            ? <p>{english ? 'Your dashboard is not available here.' : 'لوحة دورك غير متاحة حالياً.'}</p>
            : <a href={staffHome('admin', window.location, { admin: import.meta.env.VITE_STANDALONE_ADMIN_PORT })}>{english ? 'Return to your dashboard' : 'العودة إلى الرئيسية'}</a>}
        </div>
      </main>
    );
  }
  if (!user) {
    const profileError = Boolean(profileState.error);
    return (
      <div className="auth-state auth-theme-surface" lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
        <div className="auth-state__card auth-theme-card" role={profileError ? 'alert' : 'status'}>
          <AuthPreferenceControls />
          <p>{profileError
            ? (english ? 'Could not load your store manager profile.' : 'تعذّر تحميل بيانات مدير المتجر.')
            : (english ? 'Loading your dashboard...' : 'جاري تحميل لوحة مدير المتجر...')}</p>
          {profileError ? <button type="button" onClick={() => staffSession.check()}>{english ? 'Try again' : 'إعادة المحاولة'}</button> : null}
        </div>
      </div>
    );
  }
  const visible = identity.status === 'ready';
  return (
    <AuthContext.Provider value={value}>
      <div hidden={!visible} inert={!visible} aria-hidden={!visible}>
        {children}
      </div>
      {!visible ? (
        <div className="auth-state auth-theme-surface" lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
          <div className="auth-state__card auth-theme-card" role="status">
            <AuthPreferenceControls />
            <p>{english ? 'Checking your session...' : 'جارٍ التحقق من الجلسة...'}</p>
          </div>
        </div>
      ) : null}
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
