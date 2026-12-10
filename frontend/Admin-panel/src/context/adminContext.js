import { createContext, useContext } from 'react';

export const AdminContext = createContext(null);

/**
 * Session state for the admin panel, provided by AdminProvider.
 *
 * status:  'checking' | 'signed-out' | 'unreachable' | 'ready'
 * notice:  why the user is signed out: null | 'forbidden' | 'expired'
 * profile: GET /api/admin/profile → data.profile, once status is 'ready'
 * replaceProfile(profile): the profile a save returned, so the header shows it at once
 */
export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error('useAdmin must be used within AdminProvider');
  }
  return context;
}
