import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { openStaffApiPage } from './staff-api-page';

test('a hidden product can be removed after reopening and a new sale can be completed', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  await app.open('/store/');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await browser.reload();
  await screen.getByRole('navigation', 'Main navigation').getByRole('button', 'Point of Sale').tap();
  const main = screen.getByRole('main');
  await expect(main.getByRole('button', 'Add Mosaic Mirror')).toBeVisible({ timeout: 15000 });
  const product = await browser.evaluate(async () => (await (await fetch('/api/store-manager/pos/products?search=Mosaic%20Mirror')).json()).data.products.find((item) => item.name === 'Mosaic Mirror'));
  await main.getByRole('button', 'Add Mosaic Mirror').tap();
  await expect(main.getByRole('button', 'Remove Mosaic Mirror from invoice')).toBeVisible();

  const origin = await browser.evaluate(() => location.origin);
  const peer = await chromium.launch({ headless: true });
  const page = await peer.newPage();
  try {
    await openStaffApiPage(page, origin);
    const status = await page.evaluate(async ({ email, password, id }) => {
      const cookie = () => decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.split('=')[1] || '');
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      const login = await fetch('/api/staff/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': cookie() }, body: JSON.stringify({ email, password }) });
      if (!login.ok) return login.status;
      return (await fetch(`/api/admin/products/${id}/status`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': cookie() }, body: JSON.stringify({ status: 'hidden' }) })).status;
    }, { email: credentials.user('admin').username, password: process.env.E2E_USER_ADMIN_PASSWORD || 'password123', id: product.id });
    expect(status).toBe(200);
  } finally {
    await peer.close();
  }
  await browser.reload();
  await screen.getByRole('navigation', 'Main navigation').getByRole('button', 'Point of Sale').tap();
  await expect(main.getByRole('button', 'Remove Mosaic Mirror from invoice')).toBeVisible({ timeout: 15000 });
  await main.getByRole('button', 'Remove Mosaic Mirror from invoice').tap();
  await expect(main.getByText('Invoice is empty')).toBeVisible();
  const stockBefore = await browser.evaluate(async () => (await (await fetch('/api/store-manager/pos/products?search=Stock%20Transfer%20Test%20Tray')).json()).data.products.find((item) => item.name === 'Stock Transfer Test Tray').available_quantity);
  await main.getByRole('button', 'Add Stock Transfer Test Tray').tap();
  await main.getByRole('button', 'Review invoice').tap();
  await screen.getByRole('button', 'Confirm sale').tap();
  await expect(main.getByRole('button', 'New sale')).toBeVisible({ timeout: 15000 });
  const stockAfter = await browser.evaluate(async () => (await (await fetch('/api/store-manager/pos/products?search=Stock%20Transfer%20Test%20Tray')).json()).data.products.find((item) => item.name === 'Stock Transfer Test Tray').available_quantity);
  expect(stockAfter).toBe(stockBefore - 1);
  await main.getByRole('button', 'New sale').tap();
  await expect(main.getByText('Invoice is empty')).toBeVisible();

  // Keep the real draft line and removal endpoint, but simulate a product that
  // no longer hydrates from the catalog in lease responses.
  const tray = await browser.evaluate(async () => (await (await fetch('/api/store-manager/pos/products?search=Stock%20Transfer%20Test%20Tray')).json()).data.products.find((item) => item.name === 'Stock Transfer Test Tray'));
  await main.getByRole('button', 'Add Stock Transfer Test Tray').tap();
  await expect(main.getByRole('button', 'Remove Stock Transfer Test Tray from invoice')).toBeVisible();
  let omitProduct = true;
  await browser.route('**/api/store-manager/pos/draft/lease', async (route) => {
    if (route.request.method !== 'POST') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    if (response.status === 200 && omitProduct) body.products = body.products.filter((item) => item.id !== tray.id);
    await route.fulfill({ status: response.status, json: body });
  });
  await browser.reload();
  await screen.getByRole('navigation', 'Main navigation').getByRole('button', 'Point of Sale').tap();
  const missingName = `Unavailable product #${tray.id}`;
  await expect(browser.locator('[class*="desktopCart"] strong').first()).toHaveText(missingName, { timeout: 15000 });
  await expect(browser.locator('[class*="desktopCart"]').getByText('Remove this item to continue')).toBeVisible();
  await expect(main.getByRole('button', 'Review invoice')).toBeDisabled();
  await browser.locator('[class*="desktopCart"]').getByRole('button', `Remove ${missingName} from invoice`).tap();
  await expect(main.getByText('Invoice is empty')).toBeVisible();
  omitProduct = false;
  await main.getByRole('button', 'Add Stock Transfer Test Tray').tap();
  await expect(main.getByRole('button', 'Remove Stock Transfer Test Tray from invoice')).toBeVisible();
  await main.getByRole('button', 'Review invoice').tap();
  await expect(screen.getByRole('button', 'Confirm sale')).toBeVisible();
});
