import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179: what the manager money screens promise while someone types, waits or loses the connection.
const popupOf = (screen) => screen.getByTestId('centered-popup-dialog');

async function openHome(app, screen, address = '/store/') {
  await app.open(address);
  await screen.getByRole('main').getByRole('heading', /الرئيسية/, { level: 1 }).waitFor({ timeout: 15_000 });
}

test('the open home asks the server again on return to the tab, not every few seconds', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const requests: string[] = [];
  const address = /\/api\/store-manager\/dashboard$/;
  await browser.route(address, async (route) => {
    requests.push(route.request.url);
    await route.continue();
  });
  await openHome(app, screen);
  const opened = requests.length;
  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 9_000)));
  const waiting = requests.length - opened;
  await browser.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect.poll(() => requests.length - opened - waiting).toBe(1);
  expect(waiting).toBe(0);
  await browser.unroute(address);
});

test('the task filter of the home stays in the address', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const chosen = () => screen.getByRole('main').getByRole('button', { pressed: true });
  await openHome(app, screen, '/store/?tasks=nonsense');
  const fallback = await chosen().textContent();
  await screen.getByRole('main').getByRole('group', 'تصفية المهام').getByRole('button').nth(1).tap();
  await expect.poll(async () => new URL(await browser.url()).searchParams.get('tasks')).not.toBe('nonsense');
  const picked = await chosen().textContent();
  await openHome(app, screen, await browser.url());

  expect(fallback).toContain('الكل');
  expect(picked).not.toContain('الكل');
  expect(await chosen().textContent()).toBe(picked);
});

test('a home that fails to load says why and shows no amounts', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const address = /\/api\/online-manager\/dashboard$/;
  await browser.route(address, (route) => route.fulfill({ status: 500, json: { message: 'SQLSTATE' } }));
  await app.open('/store/');
  await main.getByRole('alert').waitFor({ timeout: 15_000 });
  const failed = await main.textContent();
  await browser.unroute(address);
  await main.getByRole('alert').getByRole('button', 'إعادة المحاولة').tap();

  await expect(main.getByTestId('open-treasury-popup')).toBeVisible();
  expect(failed).toContain('حدث خطأ في الخادم');
  expect(failed).not.toMatch(/SQLSTATE|\$0/);
});
