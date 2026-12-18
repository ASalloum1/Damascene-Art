import { openFromRail } from './support/staffShell.ts';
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
  await openFromRail(screen, 'Point of Sale');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'In-Store Sale (POS)')).toBeVisible({ timeout: 15_000 });
  return main;
}

/** Taps a control that issues a pairing code, then redeems that code as a phone would. */
async function pairPhone({ app, browser }, tap: () => Promise<unknown>, label: string) {
  const issued = browser.waitForResponse('**/api/store-manager/pos/pairing-codes');
  await tap();
  const { code } = await (await issued).json();
  const response = await fetch(new URL('/api/pos/phone-pairings', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, label, device_name: 'Pixel 8' }),
  });
  expect(response.status).toBe(201);
}

test('the phone-width POS keeps the pairing control, fades expired QR and returns to Products', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openPos({ app, browser, screen });
  await browser.setViewport({ width: 390, height: 844 });
  await browser.route('**/api/store-manager/pos/pairing-codes', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.expires_in = 2;
    await route.fulfill({ status: response.status, json: body });
  });
  await main.getByRole('button', 'Pair phone scanner').tap();
  const dialog = screen.getByRole('dialog', 'Pair Employee Phone as QR Scanner');
  await expect(dialog.getByText('Code expired')).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole('img', 'Single-use phone pairing QR code')).toBeVisible();
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"] img')!).opacity)).toBe('0.16');
  await dialog.getByRole('button', 'Close').last().tap();
  await screen.getByRole('button', 'Open menu').tap();
  await openFromRail(screen, 'Products');
  await expect(main.getByRole('heading', 'Products Management', { level: 1 })).toBeVisible();
});

test('the badge counts only paired phones with a recent heartbeat', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/store-manager/pos/phones', async (route) => {
    const devices = [Date.now(), Date.now() - 60_000, null].map((at, id) => ({
      id, label: 'Phone ' + id, last_seen_at: at && new Date(at).toISOString().slice(0, 19).replace('T', ' '),
      expires_at: new Date(Date.now() + 86_400_000).toISOString().slice(0, 19).replace('T', ' '), scan_count: 0,
    }));
    await route.fulfill({ status: 200, json: { devices, pos_ready: true } });
  });
  const main = await openPos({ app, browser, screen });
  await expect(main.getByRole('button', '1 phone connected')).toBeVisible();
});

test('the paired-phones window follows the approved pairing design', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openPos({ app, browser, screen });
  await pairPhone({ app, browser }, () => main.getByRole('button', 'Pair phone scanner').tap(), 'Till phone');
  const pairDialog = screen.getByRole('dialog', 'Pair Employee Phone as QR Scanner');
  await expect(pairDialog.getByText('Phone paired for scans and coupon codes')).toBeVisible({ timeout: 10_000 });
  await expect(pairDialog.getByText(/linked to .+ for 7 days/)).toBeVisible();
  await pairDialog.getByRole('button', 'Manage Paired (1/5)').tap();

  const manage = screen.getByRole('dialog', 'Paired Employee Phones');
  await expect(manage.getByText(/^1 of 5 personal phones paired for /)).toBeVisible();
  await expect.soft(manage.getByText('Pixel 8')).toBeVisible();
  await expect(manage.getByText('No scans yet')).toBeVisible();
  await manage.getByRole('button', 'Rename Till phone').tap();
  await expect(manage.getByLabel('Short phone label')).toHaveValue('Till phone');
  await manage.getByRole('button', 'Cancel rename').tap();
  await expect(manage.getByLabel('Short phone label')).toHaveCount(0);

  await manage.getByRole('button', 'Disconnect All').tap();
  const disconnect = screen.getByRole('dialog', 'Disconnect All');
  await expect(disconnect).toContainText('Disconnect all 1 paired phones immediately?');
  await expect(screen.getByRole('dialog', { visible: true })).toHaveCount(1);
  await expect(disconnect.getByRole('button', 'Cancel')).toBeFocused();
  await browser.keyboard.press('Escape');
  await expect(manage.getByRole('button', 'Disconnect All')).toBeFocused();
  await manage.getByRole('button', 'Disconnect All').tap();
  await disconnect.getByRole('button', 'Confirm Disconnect All').tap();
  await expect(manage.getByText('No employee phones paired yet')).toBeVisible({ timeout: 10_000 });
  await expect(manage.getByRole('button', 'Pair Phone Scanner')).toBeVisible();
});

// ADR 0034: a failed operation shows in the app's Toast, never inside the confirm that raised it.
test('a failed disconnect-all reports through the toast and keeps its confirm open', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const phones = '**/api/store-manager/pos/phones';
  const stamp = (at: number) => new Date(at).toISOString().slice(0, 19).replace('T', ' ');
  let answered = () => {};
  const failureAnswered = new Promise<void>((resolve) => { answered = resolve; });
  await browser.route(phones, async (route) => {
    if (route.request.method === 'DELETE') {
      await route.fulfill({ status: 500, json: {} });
      answered();
      return;
    }
    await route.fulfill({ status: 200, json: { pos_ready: true, devices: [
      { id: 1, label: 'Till phone', last_seen_at: stamp(Date.now()), expires_at: stamp(Date.now() + 86_400_000), scan_count: 0 },
    ] } });
  });
  const main = await openPos({ app, browser, screen });
  await main.getByRole('button', '1 phone connected').tap();
  const manage = screen.getByRole('dialog', 'Paired Employee Phones');
  await manage.getByRole('button', 'Disconnect All').tap();
  const disconnect = screen.getByRole('dialog', 'Disconnect All');
  await disconnect.getByRole('button', 'Confirm Disconnect All').tap();
  await failureAnswered;
  const toast = screen.getByRole('region', 'Notifications').getByRole('alert').filter({ hasText: 'Could not update paired phones.' });
  await expect(toast).toBeVisible();
  await expect(disconnect).toBeVisible();
  await expect(disconnect).not.toContainText('Could not update paired phones.');
  await browser.keyboard.press('Escape');
  await expect(manage).toBeVisible();
  await expect(manage).not.toContainText('Could not update paired phones.');
  await browser.unroute(phones);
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
  const issued = browser.waitForResponse('**/api/store-manager/pos/pairing-codes');
  await screen.getByRole('button', 'Open Pairing QR on Laptop').tap();
  await expect(screen.getByRole('dialog', 'Pair Employee Phone as QR Scanner')).toBeVisible({ timeout: 15_000 });
  const { code } = await (await issued).json();
  const response = await fetch(new URL('/api/pos/phone-pairings', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, label: 'Test scanner' }),
  });
  expect(response.status).toBe(201);
  const { token } = await response.json();
  await screen.getByRole('dialog').getByRole('button', 'Close').last().tap();
  await screen.getByRole('button', 'Open menu').tap();
  await openFromRail(screen, 'Products');
  await expect(screen.getByRole('heading', 'Products Management', { level: 1 })).toBeVisible();
  await expect.poll(async () => (await (await fetch(new URL('/api/pos/phone', app.baseUrl), {
    headers: { authorization: 'Bearer ' + token },
  })).json()).ready, { timeout: 15_000 }).toBe(false);

  // The camera is synthetic, the 409 and device grant come from the seeded Laravel stack.
  await browser.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const { generateQrCodeImage } = await import('/store/src/utils/qrCodeImage.js');
      const image = new Image();
      image.src = (await generateQrCodeImage('QR-DA-001')).dataUrl;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      const draw = () => {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, 640, 480);
        ctx.drawImage(image, 140, 60);
        requestAnimationFrame(draw);
      };
      draw();
      return canvas.captureStream(20);
    };
  });
  await browser.evaluate((value) => localStorage.setItem('damascene-phone-scanner-token', value), token);
  await browser.clearCookies();
  const scan = browser.waitForResponse('**/api/pos/phone/scans');
  await app.open('/store/phone-scanner');
  expect((await scan).status).toBe(409);
  await expect(screen.getByRole('alert')).toContainText('Laptop POS is not ready');
  await expect.soft(screen.getByRole('alert')).toContainText('is not open on the laptop');
  await expect(screen.getByRole('list', 'Recent scans from this phone')).toContainText('Laptop not ready');
  await screen.getByRole('button', 'End pairing').tap();
  await screen.getByRole('dialog', 'End pairing').getByRole('button', 'Confirm end pairing').tap();
  await expect(screen.getByRole('heading', 'Phone not paired yet')).toBeVisible();
  await expect(screen.getByRole('list', 'Recent scans from this phone')).toHaveCount(0);
  await screen.getByRole('button', 'Open Pairing QR on Laptop').tap();
  await expect(screen.getByRole('status')).toContainText('On the laptop, open Point of Sale');

});

test('a branch with five paired phones sees the limit on the pair button', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openPos({ app, browser, screen });
  await pairPhone({ app, browser }, () => main.getByRole('button', 'Pair phone scanner').tap(), 'Phone 1');
  const pairDialog = screen.getByRole('dialog', 'Pair Employee Phone as QR Scanner');
  for (let index = 2; index <= 5; index++) {
    await expect(pairDialog.getByText('Phone paired for scans and coupon codes')).toBeVisible({ timeout: 10_000 });
    await pairPhone({ app, browser }, () => pairDialog.getByRole('button', 'Pair Another Phone').tap(), `Phone ${index}`);
  }
  await expect(pairDialog.getByRole('button', 'Manage Paired (5/5)')).toBeVisible({ timeout: 10_000 });
  await pairDialog.getByRole('button', 'Manage Paired (5/5)').tap();
  const manage = screen.getByRole('dialog', 'Paired Employee Phones');
  await expect(manage.getByRole('button', 'Limit Reached (5/5)')).toBeDisabled();
});
