import { expect } from 'e2e';

/**
 * Signs this browser in as another staff member through the staff API (ADR 0014 cookie session).
 * It drops this context's cookies instead of logging out, so the saved admin session that other
 * tests reuse stays valid on the server. Call it on a plain API page (for example
 * `/api/staff/me`), so the Admin app does not react to the session change. `user` is an
 * `e2e.config.ts` login, such as `credentials.user('manager')`. Its password is an opaque Secret
 * that e2e fills only into a password field and refuses in `browser.evaluate` (POLICY_DENIED;
 * `node_modules/e2e/dist/config/secrets.d.ts`), so this API login sends the seed's public password.
 * A run that overrides that password fails the 200 check below.
 */
export async function signInStaff(browser, user: { username: string }) {
  await browser.clearCookies();
  const status = await browser.evaluate(async (email: string) => {
    const readToken = () => decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    await fetch('/sanctum/staff/csrf-cookie', { credentials: 'same-origin' });
    const token = readToken();
    const response = await fetch('/api/staff/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ email, password: 'password123' }),
    });
    return response.status;
  }, user.username);
  expect(status).toBe(200);
}
