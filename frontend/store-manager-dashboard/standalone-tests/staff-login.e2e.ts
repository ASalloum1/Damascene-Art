import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('standalone signed-out root reaches the shared staff login route', async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await expect(screen.getByRole('complementary').getByLabel('اللغة')).toBeVisible();
  await expect(screen.getByRole('button', 'إظهار الأحرف')).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  const toast = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await expect(toast).toHaveText('راجع الحقول المظلّلة ثم أعد المحاولة.');
  await expect(toast.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  await expect(screen.getByLabel('البريد الإلكتروني')).toBeFocused();
  await screen.getByRole('link', 'العودة إلى المتجر').tap();
  await expect(screen.getByRole('banner')).toBeVisible();
  await expect(screen.getByRole('contentinfo')).toBeVisible();
});

test('wrong-role login remains retryable when its standalone dashboard is offline', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await browser.setViewport({ width: 375, height: 812 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await screen.getByLabel('Email address').fill(admin.username);
  await screen.getByLabel('Password').fill(admin.password);
  await screen.getByRole('button', 'Sign in').tap();

  await expect(screen.getByRole('heading', 'Your dashboard is unavailable')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('alert')).toContainText('Your sign-in succeeded, but your role dashboard could not be reached right now.');
  await expect(screen.getByRole('link', 'Try again')).toBeVisible();
  await expect(screen.getByText(/Signed in as/)).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');

  await browser.reload();
  await expect(screen.getByRole('heading', 'Your dashboard is unavailable')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('alert')).toContainText('Your sign-in succeeded, but your role dashboard could not be reached right now.');
  await expect(screen.getByRole('link', 'Try again')).toBeVisible();
  await expect(screen.getByText(/Signed in as/)).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('same-origin logout clears the standalone fallback and cancels its pending home probe', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  let destinationProbeCount = 0;
  let releaseSecondProbe = () => {};
  let signalSecondProbe = () => {};
  let finishSecondProbe = () => {};
  const secondProbeStarted = new Promise<void>((resolve) => { signalSecondProbe = resolve; });
  const secondProbeFinished = new Promise<void>((resolve) => { finishSecondProbe = resolve; });
  const heldSecondProbe = new Promise<void>((resolve) => { releaseSecondProbe = resolve; });
  await browser.route(/^http:\/\/127\.0\.0\.1:\d+\/$/, async (route) => {
    destinationProbeCount += 1;
    if (destinationProbeCount === 1) {
      await route.abort();
      return;
    }
    signalSecondProbe();
    await heldSecondProbe;
    try {
      await route.fulfill({ status: 200, body: 'dashboard probe response' });
    } catch {
      // The session logout can abort this already-held cross-origin request.
    } finally {
      finishSecondProbe();
    }
  });

  await app.open('/staff/login');
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Email address').fill(admin.username);
  await screen.getByLabel('Password').fill(admin.password);
  await screen.getByRole('button', 'Sign in').tap();
  await expect(screen.getByRole('heading', 'Your dashboard is unavailable')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('alert')).toContainText('Your sign-in succeeded, but your role dashboard could not be reached right now.');
  await expect(screen.getByText(/Signed in as/)).toBeVisible();

  const [refreshedSession] = await Promise.all([
    browser.waitForResponse('**/api/staff/me'),
    browser.evaluate(() => window.dispatchEvent(new Event('focus'))),
  ]);
  expect(refreshedSession.status).toBe(200);
  await secondProbeStarted;

  try {
    const [revokedSessionCheck] = await Promise.all([
      browser.waitForResponse('**/api/staff/me'),
      browser.evaluate(() => {
        const storageKey = 'damascene-staff-session-event';
        const frame = document.createElement('iframe');
        frame.id = 'e2e-logout-source';
        frame.hidden = true;
        frame.src = 'about:blank';
        document.body.appendChild(frame);
        const sourceDocument = frame.contentWindow;
        if (!sourceDocument) throw new Error('The same-origin logout frame is unavailable.');
        const xsrfCookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-STAFF='));
        if (!xsrfCookie) throw new Error('The staff CSRF cookie is unavailable.');
        const xsrfToken = decodeURIComponent(xsrfCookie.slice('XSRF-STAFF='.length));
        window.addEventListener('storage', (event) => {
          if (event.key === storageKey) document.documentElement.dataset.e2eStorageLogout = 'received';
        });
        void sourceDocument.fetch(`${window.location.origin}/api/staff/logout`, {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json', 'X-XSRF-TOKEN': xsrfToken },
        }).then((response) => {
          frame.dataset.logoutStatus = String(response.status);
          sourceDocument.localStorage.setItem(storageKey, crypto.randomUUID());
        }).catch((error: unknown) => {
          frame.dataset.logoutError = error instanceof Error ? error.message : String(error);
        });
      }),
    ]);
    expect(revokedSessionCheck.status).toBe(401);
    expect(await browser.evaluate(() => document.querySelector<HTMLIFrameElement>('#e2e-logout-source')?.dataset.logoutStatus)).toBe('204');
    expect(await browser.evaluate(() => document.documentElement.dataset.e2eStorageLogout)).toBe('received');
    await expect(screen.getByRole('heading', 'Staff sign in')).toBeVisible();
    expect(new URL(await browser.url()).pathname).toBe('/staff/login');
  } finally {
    releaseSecondProbe();
    await secondProbeFinished;
    await browser.evaluate(() => document.getElementById('e2e-logout-source')?.remove());
  }

  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 150)));
  await expect(screen.getByRole('heading', 'Staff sign in')).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');
});
