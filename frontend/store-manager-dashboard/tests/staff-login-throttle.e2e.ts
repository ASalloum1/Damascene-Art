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
  const wait = Number(limited.headers['retry-after']);
  expect(wait).toBeGreaterThan(0);
  const alert = screen.getByRole('main').getByRole('alert');
  // The wait runs down while it is read, and the button waits with it (#404).
  const left = async (words: RegExp) => Number(words.exec(await alert.textContent() ?? '')?.[1] ?? NaN);
  const start = await left(/انتظر (\d+) ثانية/);
  expect(start).toBeLessThanOrEqual(wait);
  expect(start).toBeGreaterThan(0);
  await expect.poll(() => left(/انتظر (\d+) ثانية/)).toBeLessThan(start);
  await expect(submit).toBeDisabled();
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await expect(alert).toContainText(/Wait \d+ seconds/);
  expect(await left(/Wait (\d+) seconds/)).toBeLessThan(start);
});
