import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #160 (spec #157, owner decision Q1 of 2026-12-11): phone pairing on the POS laptop against R-PH
// (`prototype/qr-phone-pairing` @ 615793d2, PhonePairingModals.jsx). Register row GAP-02.

async function openPos({ app, browser, screen }) {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.reload();
  await screen.getByRole('navigation', 'Main navigation').getByRole('button', 'Point of Sale').tap();
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'In-store sale')).toBeVisible({ timeout: 15_000 });
  return main;
}

/** Taps a control that issues a pairing code, then redeems that code as a phone would. */
async function pairPhone({ app, browser }, tap: () => Promise<unknown>, label: string) {
  const issued = browser.waitForResponse('**/api/store-manager/pos/pairing-codes');
  await tap();
  const { code } = await (await issued).json();
  const response = await fetch(new URL('/api/pos/phone-pairings', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, label }),
  });
  expect(response.status).toBe(201);
}

test('the paired-phones window follows the approved pairing design', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openPos({ app, browser, screen });
  await pairPhone({ app, browser }, () => main.getByRole('button', 'Pair phone scanner').tap(), 'Till phone');
  const pairDialog = screen.getByRole('dialog', 'Pair Employee Phone as QR Scanner');
  await expect(pairDialog.getByText('Phone paired with scan-only access')).toBeVisible({ timeout: 10_000 });
  await expect(pairDialog.getByText(/linked to .+ for 7 days/)).toBeVisible();
  await pairDialog.getByRole('button', 'Manage Paired (1/5)').tap();

  const manage = screen.getByRole('dialog', 'Paired Employee Phones');
  await expect(manage.getByText(/^1 of 5 personal phones paired for /)).toBeVisible();
  await expect(manage.getByText('No scans yet')).toBeVisible();
  await manage.getByRole('button', 'Rename Till phone').tap();
  await expect(manage.getByLabel('Short phone label')).toHaveValue('Till phone');
  await manage.getByRole('button', 'Cancel rename').tap();
  await expect(manage.getByLabel('Short phone label')).toHaveCount(0);

  await manage.getByRole('button', 'Disconnect All').tap();
  await expect(manage.getByRole('alert')).toContainText('Disconnect all 1 paired phones immediately?');
  await expect(manage.getByRole('button', 'Disconnect All')).toHaveCount(0);
  await manage.getByRole('button', 'Confirm Disconnect All').tap();
  await expect(manage.getByText('No employee phones paired yet')).toBeVisible({ timeout: 10_000 });
  await expect(manage.getByRole('button', 'Pair Phone Scanner')).toBeVisible();
});

test('a branch with five paired phones sees the limit on the pair button', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openPos({ app, browser, screen });
  await pairPhone({ app, browser }, () => main.getByRole('button', 'Pair phone scanner').tap(), 'Phone 1');
  const pairDialog = screen.getByRole('dialog', 'Pair Employee Phone as QR Scanner');
  for (let index = 2; index <= 5; index++) {
    await expect(pairDialog.getByText('Phone paired with scan-only access')).toBeVisible({ timeout: 10_000 });
    await pairPhone({ app, browser }, () => pairDialog.getByRole('button', 'Pair another phone').tap(), `Phone ${index}`);
  }
  await expect(pairDialog.getByRole('button', 'Manage Paired (5/5)')).toBeVisible({ timeout: 10_000 });
  await pairDialog.getByRole('button', 'Manage Paired (5/5)').tap();
  const manage = screen.getByRole('dialog', 'Paired Employee Phones');
  await expect(manage.getByRole('button', 'Limit Reached (5/5)')).toBeDisabled();
});

test('an unpaired phone reads the not-paired panel in the dark theme', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.removeItem('damascene-phone-scanner-token');
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('heading', 'Phone not paired yet')).toBeVisible({ timeout: 15_000 });
  // R-PH dark: a light heading and light grey copy on the navy screen.
  const colours = await browser.evaluate(() => {
    const heading = [...document.querySelectorAll('h1, h2, h3')].find((node) => node.textContent?.trim() === 'Phone not paired yet');
    const copy = heading?.parentElement?.querySelector('p');
    const light = (node) => {
      if (!node) return false;
      const [r, g, b] = getComputedStyle(node).color.match(/\d+(\.\d+)?/g)!.map(Number);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55;
    };
    return [light(heading), light(copy)];
  });
  expect(colours).toEqual([true, true]);
});
