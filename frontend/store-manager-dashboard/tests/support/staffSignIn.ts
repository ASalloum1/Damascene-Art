import { credentials, expect } from 'e2e';

// Staff sign-in for the store-manager suite. `user` is an `e2e.config.ts` login, such as
// `credentials.user('manager')`: e2e fills its password Secret only into the password field.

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

/** Fills and sends the `/staff/login` form as `user`, in the language the page shows. */
export async function submitStaffLogin({ app, browser, screen }, user) {
  await app.open('/staff/login');
  const english = await browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1') === 'en');
  const form = screen.getByRole('main');
  await form.getByLabel(english ? 'Email address' : 'البريد الإلكتروني').fill(user.username);
  await form.getByLabel(english ? 'Password' : 'كلمة المرور').fill(user.password);
  await form.getByRole('button', english ? 'Sign in' : 'تسجيل الدخول').tap();
}

/** Signs a branch or online manager in through the form and waits for the dashboard's sidebar. */
export async function signInStaff({ app, browser, screen }, user) {
  await submitStaffLogin({ app, browser, screen }, user);
  const english = await browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1') === 'en');
  await expect(screen.getByRole('navigation', english ? 'Main navigation' : 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
}

/** Ends this context's staff session on the server (`POST /api/staff/logout`). */
export async function signOutStaff(browser) {
  const csrf = await browser.evaluate(async () => (await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' })).status);
  expect(csrf).toBe(204);
  const token = await staffXsrfToken(browser);
  if (!token) throw new Error('Staff CSRF cookie is unavailable.');
  const status = await browser.evaluate(async (xsrf: string) => (await fetch('/api/staff/logout', {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf },
  })).status, token);
  expect(status).toBe(204);
}

/** Ends the current staff session on the server, then signs `user` in and waits for their app. */
export async function switchStaff({ app, browser, screen }, user) {
  await signOutStaff(browser);
  await submitStaffLogin({ app, browser, screen }, user);
  await expect(browser).toHaveURL(user.username === credentials.user('admin').username ? '/admin/' : '/store/');
}

/** Sends a JSON request from the page with its staff session; unsafe methods carry the CSRF token. */
export async function browserApi(browser, path: string, method = 'GET', body?: unknown) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    if (await staffXsrfToken(browser) === '') {
      await browser.evaluate(async () => (await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' })).status);
    }
    const token = await staffXsrfToken(browser);
    if (!token) throw new Error('Staff CSRF cookie is unavailable.');
    headers['Content-Type'] = 'application/json';
    headers['X-XSRF-TOKEN'] = token;
  }
  return browser.evaluate(async ({ path, method, headers, body }) => {
    const response = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      body: body == null ? undefined : JSON.stringify(body),
    });
    return { status: response.status, payload: await response.json().catch(() => null) };
  }, { path, method, headers, body: body ?? null });
}
