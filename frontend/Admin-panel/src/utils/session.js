import { staffHome } from '../../../shared/staffNavigation.mjs';

// The backend-authenticated profile carries the role checked by Sanctum.
export function isAdminUser(user) {
  return String(user?.type || '').trim().toLowerCase() === 'admin';
}

export function adminStoreHome(location, baseUrl, storePort) {
  if (baseUrl !== '/') return staffHome('store-manager', location, {});
  return storePort ? staffHome('store-manager', location, { store: storePort }) : null;
}
