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

  const row = main.getByRole('region', 'أرصدة ومنح المستودع').getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await expect(row).toContainText('7');
  expect(await hasArabicDigits(browser)).toBe(false);
  await expectRtlViewport(browser, 1440);
  const grant = row.getByLabel('منحة Mosaic Mirror');

  // Retries share this isolated database, so re-establish the seeded value first.
  await grant.fill('2');
  await row.getByRole('button', 'حفظ منحة Mosaic Mirror').tap();
  await expect(grant).toHaveValue('2');
  await grant.fill('4');
  await row.getByRole('button', 'حفظ منحة Mosaic Mirror').tap();
  await expect(row).toContainText('4', { timeout: 10_000 });

  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('heading', 'منح مخزون المستودع', { level: 2 })).toBeVisible();
  await expect(row.getByLabel('منحة Mosaic Mirror')).toHaveValue('4');
  await expectRtlViewport(browser, 390);
  // Three tabs on the first row, the fourth centred below, as in the approved design.
  const tabTops = await browser.evaluate(() => [...document.querySelectorAll('[role="tablist"] [role="tab"]')].map((tab) => tab.offsetTop));
  expect(tabTops[1]).toBe(tabTops[0]);
  expect(tabTops[2]).toBe(tabTops[0]);
  expect(tabTops[3]).toBeGreaterThan(tabTops[0]);

  await grant.fill('2');
  await row.getByRole('button', 'حفظ منحة Mosaic Mirror').tap();
  await expect(grant).toHaveValue('2');
});
