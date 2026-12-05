import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(width);
}

const hasArabicDigits = (browser) => browser.evaluate(() => /[\u0660-\u0669\u06F0-\u06F9]/.test(document.body.innerText));

test('an admin updates the online warehouse grant within physical stock', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'المخزون والمستودع').tap();
  // #86: the tab leads with the approved inventory view over every location.
  const levels = main.getByRole('region', 'أرصدة الأصناف');
  await expect(levels.getByRole('heading', 'أرصدة المستودع والفروع')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', /^كل الأصناف/)).toHaveAttribute('aria-pressed', 'true');
  const mirrorStock = await browser.evaluate(async () => {
    const read = async (url) => (await (await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data;
    const [catalog, stock] = await Promise.all([read('/api/admin/products'), read('/api/admin/transfers')]);
    const { id } = catalog.products.find((product) => product.name === 'Mosaic Mirror');
    return { code: `DA-${String(id).padStart(3, '0')}`, total: stock.balances.filter((balance) => balance.product_id === id).reduce((sum, balance) => sum + balance.quantity, 0) };
  });
  await main.getByLabel('بحث في أرصدة الأصناف').fill(`qr-${mirrorStock.code}`);
  const stockRow = levels.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(stockRow).toContainText(mirrorStock.code);
  await expect(stockRow.getByRole('cell').nth(1)).toHaveText(String(mirrorStock.total));
  await expect(levels.getByRole('row')).toHaveCount(2);
  await main.getByLabel('بحث في أرصدة الأصناف').fill('');

  // Owner-approved placement A: the row action opens a one-product window with live validation.
  const row = levels.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  const edit = row.getByRole('button', 'تعديل المنحة: Mosaic Mirror');
  const dialog = screen.getByRole('dialog', 'منحة المتجر الإلكتروني');
  const grant = dialog.getByLabel('الكمية الممنوحة');
  const save = dialog.getByRole('button', 'حفظ المنحة');
  await edit.tap();
  await expect(dialog).toContainText('رصيد المستودع: 7');
  await grant.fill('8');
  await expect(dialog.getByRole('alert')).toContainText('تجاوزت الكمية المتاحة (المتاح: 7)');
  await expect(save).toBeDisabled();
  await grant.fill('-1');
  await expect(dialog.getByRole('alert')).toContainText('أدخل عدداً صحيحاً');

  // Retries share this isolated database, so re-establish the seeded value first.
  await grant.fill('2');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await save.tap();
  await expect(dialog).toHaveCount(0);
  await edit.tap();
  // The control starts at the current grant and steps with − and +, or takes typing.
  await expect(dialog).toContainText('المنحة الحالية: 2');
  await expect(grant).toHaveValue('2');
  const plus = dialog.getByRole('button', 'زيادة منحة Mosaic Mirror');
  const minus = dialog.getByRole('button', 'إنقاص منحة Mosaic Mirror');
  await plus.tap();
  await plus.tap();
  await plus.tap();
  await expect(grant).toHaveValue('5');
  await minus.tap();
  await expect(grant).toHaveValue('4');
  await grant.fill('7');
  await expect(plus).toBeDisabled();
  await grant.fill('0');
  await expect(minus).toBeDisabled();
  await grant.fill('4');
  await save.tap();
  await expect(dialog).toHaveCount(0);
  await edit.tap();
  await expect(dialog).toContainText('المنحة الحالية: 4');
  await expect(grant).toHaveValue('4');
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('grant-row-window-ar-light-desktop');
  await dialog.getByRole('button', 'إغلاق').last().tap();

  await browser.setViewport({ width: 390, height: 844 });
  await expect(edit).toBeVisible();
  await expectRtlViewport(browser, 390);
  // The action takes the third column, as the branch inventory does in the approved layout.
  expect(await browser.evaluate(() => [...document.querySelectorAll('section[aria-label="أرصدة الأصناف"] thead th')].filter((cell) => cell.offsetWidth > 0).length)).toBe(3);
  // Three tabs on the first row, the fourth centred below, as in the approved design.
  const tabTops = await browser.evaluate(() => [...document.querySelectorAll('[role="tablist"] [role="tab"]')].map((tab) => tab.offsetTop));
  expect(tabTops[1]).toBe(tabTops[0]);
  expect(tabTops[2]).toBe(tabTops[0]);
  expect(tabTops[3]).toBeGreaterThan(tabTops[0]);
  await app.screenshot('grant-row-action-ar-light-mobile');

  await edit.tap();
  await grant.fill('2');
  await save.tap();
  await expect(dialog).toHaveCount(0);
  await edit.tap();
  await expect(grant).toHaveValue('2');
});
