import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Owner, 23 Dec 2026 (#375): the window before printing shows the name the label prints: the English
// one in the English interface, or the saved Arabic one where the product has none (ADR 0038).
test('the English print windows show the names the label prints', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.staff.language.v1', 'en');
  });
  // The seeded products have one name each, so the list gets an Arabic one here.
  await browser.route(/\/api\/admin\/products(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const product of body.data.products) {
      if (product.name === 'Mosaic Mirror') Object.assign(product, { name: 'مرآة فسيفساء', english_name: 'Mosaic Mirror' });
      if (product.name === 'Wooden Box') Object.assign(product, { name: 'صندوق خشبي', english_name: null });
    }
    await route.fulfill({ status: response.status, json: body });
  });
  const main = screen.getByRole('main');
  await app.open('/products');
  await main.getByLabel('Rows per page').selectOption('50');
  await main.getByRole('button', 'Select QR label for مرآة فسيفساء').tap();
  await main.getByRole('button', 'Select QR label for صندوق خشبي').tap();
  await main.getByRole('region', 'QR label selection').getByRole('button', 'Review & Print (2)').tap();
  const batch = screen.getByRole('dialog', 'Print Batch QR Labels (4 labels)');
  await expect(batch.getByRole('group', 'Labels for Mosaic Mirror')).toBeVisible();
  await expect(batch.getByText('Mosaic Mirror', { exact: true })).toBeVisible();
  await expect(batch).not.toContainText('مرآة فسيفساء');
  await expect(batch.getByText('صندوق خشبي', { exact: true })).toBeVisible();
  await batch.getByRole('button', 'Close').tap();

  await main.getByLabel('Search name or QR...').fill('مرآة فسيفساء');
  await main.getByRole('row').filter({ hasText: 'مرآة فسيفساء' }).getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Print QR Labels').tap();
  const single = screen.getByRole('dialog', 'Print Single-Product QR Labels');
  await expect(single.getByRole('img', 'QR code for Mosaic Mirror')).toBeVisible();
  await expect(single.getByText('Mosaic Mirror', { exact: true })).toBeVisible();
  await expect(single).not.toContainText('مرآة فسيفساء');
});
