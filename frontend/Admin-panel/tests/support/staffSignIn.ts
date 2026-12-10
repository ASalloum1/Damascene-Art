import { expect } from 'e2e';

/**
 * The staff CSRF token from this page's `XSRF-STAFF` cookie (ADR 0014), for a request a test
 * sends from the page. `browser.evaluate` sends its function to the page as source text
 * (`node_modules/@e2e-dev/web/dist/evaluation.d.ts`), so code inside it cannot call this helper:
 * read the token first and pass it in as an argument.
 */
export async function staffXsrfToken(browser): Promise<string> {
  return browser.evaluate(() => decodeURIComponent(
    document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '',
  ));
}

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
  const csrf = await browser.evaluate(async () => (await fetch('/sanctum/staff/csrf-cookie', { credentials: 'same-origin' })).status);
  expect(csrf).toBe(204);
  const status = await browser.evaluate(async ([email, token]: [string, string]) => {
    const response = await fetch('/api/staff/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ email, password: 'password123' }),
    });
    return response.status;
  }, [user.username, await staffXsrfToken(browser)]);
  expect(status).toBe(200);
}
