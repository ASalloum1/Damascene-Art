import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179: what the manager money screens promise while someone types, waits or loses the connection.
const popupOf = (screen) => screen.getByTestId('centered-popup-dialog');

async function openHome(app, screen, address = '/store/') {
  await app.open(address);
  await screen.getByRole('main').getByRole('heading', /الرئيسية/, { level: 1 }).waitFor({ timeout: 15_000 });
}

// ADR 0013: the count is what the manager counted, so the field never starts from the calculated balance.
for (const role of ['store-manager', 'online-manager']) {
  test(`the ${role} cash count opens empty and saves only a counted amount`, { session: role }, async ({ app, screen }) => {
    await openHome(app, screen);
    await screen.getByRole('main').getByTestId('open-treasury-popup').tap();
    const count = popupOf(screen).getByRole('spinbutton');
    const save = popupOf(screen).getByRole('button', 'حفظ العدّ الفعلي');
    await count.waitFor();
    const opened = { value: await count.inputValue(), canSave: await save.isEnabled(), verdicts: await popupOf(screen).getByText(/^مطابق تماماً|^فرق قبل الحفظ/).count() };

    await count.fill('-3');
    const negative = { canSave: await save.isEnabled(), invalid: await count.getAttribute('aria-invalid') };
    await count.fill('0');

    expect(opened).toEqual({ value: '', canSave: false, verdicts: 0 });
    expect(negative).toEqual({ canSave: false, invalid: 'true' });
    await expect(save).toBeEnabled();
  });
}

test('the branch count popup keeps its save button in the footer', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  await screen.getByRole('main').getByTestId('open-cash-count-popup').tap();
  await expect(browser.locator('[data-testid="centered-popup-dialog"] [data-staff-dialog-footer]').getByRole('button', 'حفظ العدّ الفعلي')).toBeVisible();
});

test('closing the count popup asks before a typed count is lost', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  await screen.getByRole('main').getByTestId('open-cash-count-popup').tap();
  const count = popupOf(screen).getByRole('spinbutton');
  await count.fill('12.5');
  await count.press('Escape');
  await screen.getByRole('button', 'متابعة التعديل').tap();
  const kept = await count.inputValue();
  await count.press('Escape');
  await screen.getByRole('button', 'تجاهل التغييرات').tap();

  expect(kept).toBe('12.5');
  await expect(popupOf(screen)).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('data-testid')))
    .toBe('open-cash-count-popup');
});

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
