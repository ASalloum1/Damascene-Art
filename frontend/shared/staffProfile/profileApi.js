import { createApiError } from '../apiErrorMessages.mjs';
import { staffSession } from '../browserStaffSession.mjs';

/** The answer's `data`, or an error with the page's own words and the `status` and `body` of the answer. */
async function send(path, init = {}) {
  let response;
  try {
    response = await staffSession.request(path, init);
  } catch (error) {
    if (error?.name === 'AbortError' || init.signal?.aborted) throw error;
    const failure = createApiError(0, null);
    failure.cause = error;
    throw failure;
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw createApiError(response.status, payload);
  return payload?.data ?? {};
}

const put = (body) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** `role` is 'admin', 'store-manager' or 'online-manager', as in the address of its own routes. */
export const readProfile = async (role, signal) => (await send(`/api/${role}/profile`, { signal })).profile;
export const saveProfile = async (role, body) => (await send(`/api/${role}/profile`, put(body))).profile;
export const savePassword = (role, body) => send(`/api/${role}/profile/password`, put(body));

export async function uploadPhoto(file) {
  const body = new FormData();
  body.append('photo', file);
  return (await send('/api/staff/profile/photo', { method: 'POST', body })).profile_photo_url;
}
export const removePhoto = async () => (await send('/api/staff/profile/photo', { method: 'DELETE' })).profile_photo_url;

export const readDevices = async (signal) => (await send('/api/staff/sessions', { signal })).sessions;
export const endOtherDevices = async () => (await send('/api/staff/sessions/others', { method: 'DELETE' })).ended;
