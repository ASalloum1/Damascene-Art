import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { staffIdentityKey } from '../../../shared/staffAuth.mjs';
import { fetchProfile } from '../api/adminApi.js';
import { disconnectStaffEcho } from '../utils/staffEcho.js';
import { isAdminUser } from '../utils/session.js';
import { AdminContext } from './adminContext.js';

function CookieAdminProvider({ children }) {
  const identity = useSyncExternalStore(staffSession.subscribe, staffSession.snapshot);
  const [profileState, setProfileState] = useState({ identityKey: null, profile: null, status: 'checking' });
  const identityKey = staffIdentityKey(identity.user);
  const hasCurrentProfile = profileState.identityKey === identityKey && profileState.status === 'ready';
  useEffect(() => { staffSession.check(); }, []);
  useEffect(() => {
    if (identity.status !== 'ready' || !identity.user || !isAdminUser(identity.user) || hasCurrentProfile) return undefined;
    const controller = new AbortController();
    fetchProfile({ signal: controller.signal })
      .then((data) => setProfileState({ identityKey, profile: data?.profile ?? null, status: 'ready' }))
      .catch((error) => {
        if (!controller.signal.aborted) setProfileState({ identityKey, profile: null, status: error?.status === 403 ? 'forbidden' : 'unreachable' });
      });
    return () => controller.abort();
  }, [identity.user, identityKey, identity.status, hasCurrentProfile]);
  const unavailable = identity.status === 'unavailable';
  const status = identity.status === 'checking' ? 'checking'
    : !identity.user ? (unavailable ? 'unreachable' : 'signed-out')
      : !isAdminUser(identity.user) ? 'forbidden'
        : profileState.identityKey !== identityKey ? (unavailable ? 'unreachable' : 'checking')
          : profileState.status !== 'ready' ? profileState.status
            // The page of a confirmed admin stays mounted through a check, and through one that failed.
            : unavailable ? 'interrupted' : identity.status;
  // The live connection closes only once the server ended the session (#243). `false` tells the
  // header the sign-out failed and the session, with its live updates, is still open.
  const logout = useCallback(async () => {
    const response = await staffSession.logout();
    if (response.ok || response.status === 401) {
      disconnectStaffEcho();
      window.location.replace('/staff/login');
      return true;
    }
    console.error('CookieAdminProvider.logout: sign-out refused', { status: response.status });
    return false;
  }, []);
  const retry = useCallback(() => staffSession.check(), []);
  // A saved profile replaces the loaded one, so the header shows the new name at once.
  const replaceProfile = useCallback((profile) => {
    setProfileState((state) => (state.identityKey === identityKey && profile ? { ...state, profile } : state));
  }, [identityKey]);
  const broadcastChannelKey = identity.user?.broadcast_channel_key ?? null;
  const value = useMemo(
    () => ({ status, profile: profileState.profile, broadcastChannelKey, logout, retry, replaceProfile }),
    [status, profileState.profile, broadcastChannelKey, logout, retry, replaceProfile],
  );
  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function AdminProvider({ children }) {
  return <CookieAdminProvider>{children}</CookieAdminProvider>;
}
