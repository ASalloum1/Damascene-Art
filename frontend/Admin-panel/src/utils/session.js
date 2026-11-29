// The backend-authenticated profile carries the role checked by Sanctum.
export function isAdminUser(user) {
  return String(user?.type || '').trim().toLowerCase() === 'admin';
}
