import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #162 (spec #157): «المخزون والمستودع» (register row B162-03). Adding a batch from a product's details
// keeps the approved QR card; in the dark theme its code chip stays gold, as #86 §5 and #160 (e0bcce85) set.

const isDark = (colour: string) => {
  const [r, g, b] = (colour.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.35;
};

test('a stores manager adds a batch from the warehouse tab and reads its QR code in the dark theme', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    return true;
  });
  await app.open('/products?tab=warehouse');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة الأصناف').fill('DA-001');
  await main.getByRole('button', /^Mosaic Mirror/).tap();
  await screen.getByRole('dialog').getByRole('button', 'إضافة دفعة').tap();

  const batch = screen.getByRole('dialog', 'إضافة دفعة لصنف موجود');
  await expect(batch).toContainText('QR-DA-001');
  const chip = await browser.evaluate(() => {
    const node = [...document.querySelectorAll('[role="dialog"] bdi')].find((item) => item.textContent?.startsWith('QR-'));
    return node ? getComputedStyle(node).color : 'missing';
  });
  // A missing chip fails too: the check cannot pass without one.
  expect(chip === 'missing' || isDark(chip)).toBe(false);
});

// B162-09 (#86 at 24c50983): «نقل بضاعة» from a product's details opens the window with that product chosen.
test('a stores manager opens the transfer window for a product from its warehouse details', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=warehouse');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة الأصناف').fill('Fulfillment Test Bowl');
  await main.getByRole('button', /^Fulfillment Test Bowl/).tap();
  await screen.getByRole('dialog').getByRole('button', 'نقل بضاعة').tap();

  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(dialog.getByRole('region', 'أرصدة الصنف المختار')).toContainText('Fulfillment Test Bowl', { timeout: 15_000 });
  await expect(dialog.getByRole('button', /المنتج/)).toContainText('Fulfillment Test Bowl');
});
