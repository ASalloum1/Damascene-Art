import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Keep this file on its own seeded stack in the isolated manager runner.
test('staff login shows the server wait in Western digits after the last allowed attempt', async ({ app, browser, screen }) => {
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill('unknown@example.invalid');
  await screen.getByLabel('كلمة المرور').fill('incorrect-password');
  const submit = screen.getByRole('button', 'تسجيل الدخول');
  const attempt = async () => {
    const response = browser.waitForResponse('**/api/staff/login');
    await submit.tap();
    return response;
  };
  const first = await attempt();
  expect(first.status).toBe(401);
  const remaining = Number(first.headers['x-ratelimit-remaining']);
  expect(remaining).toBeGreaterThan(0);
  for (let i = 0; i < remaining; i += 1) {
    expect((await attempt()).status).toBe(401);
  }
  const limited = await attempt();
  expect(limited.status).toBe(429);
  const wait = limited.headers['retry-after'];
  expect(Number(wait)).toBeGreaterThan(0);
  const alert = screen.getByRole('main').getByRole('alert');
  await expect(alert).toContainText(`انتظر ${wait} ثانية`);
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await expect(alert).toContainText(`Wait ${wait} seconds`);
});
