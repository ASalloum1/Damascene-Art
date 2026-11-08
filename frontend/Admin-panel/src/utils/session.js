// Stored login session and the admin role guard.
//
// The customer site, the admin panel and the store-manager dashboard share
// one origin behind the dev gateway, so they share these localStorage keys:
// logging in on the storefront as an admin opens this panel directly.
//
// The stored user only decides what to show first. The backend is the real
// guard: every /api/admin/* route sits behind `auth:sanctum` + `actor:admin`,
// and AdminProvider confirms the session with GET /api/admin/profile.

const TOKEN_KEY = 'token';
const USER_KEY = 'user';

export const SESSION_EXPIRED_EVENT = 'admin-session-expired';

/** Thrown by AdminProvider.login when the credentials are not an admin's. */
export class NotAdminError extends Error {
  constructor() {
    super('This account is not an admin account.');
    this.name = 'NotAdminError';
  }
}

export function readStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function readStoredUser() {
  try {
    return JSON.parse(window.localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export function storeSession(token, user) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (error) {
    console.error('storeSession: could not write the session to localStorage', error);
  }
}

export function clearStoredSession() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

/**
 * Role guard. The login response and the stored user carry the actor in
 * `type` ('admin' | 'customers' | 'store-manager'), the same value the
 * backend's `actor:admin` middleware checks.
 */
export function isAdminUser(user) {
  return String(user?.type || '').trim().toLowerCase() === 'admin';
}
