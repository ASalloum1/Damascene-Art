import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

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

test('an admin updates the online warehouse grant within physical stock', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });

  await screen.getByRole('navigation').getByRole('button', 'منح مخزون المستودع').tap();
  const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await expect(row).toContainText('٧');
  await expectRtlViewport(browser, 1440);
  const grant = row.getByLabel('منحة Mosaic Mirror');

  // Retries share this isolated database, so re-establish the seeded value first.
  await grant.fill('2');
  await row.getByRole('button', 'حفظ منحة Mosaic Mirror').tap();
  await expect(grant).toHaveValue('2');
  await grant.fill('4');
  await row.getByRole('button', 'حفظ منحة Mosaic Mirror').tap();
  await expect(row).toContainText('٤', { timeout: 10_000 });

  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('heading', 'منح مخزون المستودع', { level: 1 })).toBeVisible();
  await expect(row.getByLabel('منحة Mosaic Mirror')).toHaveValue('4');
  await expectRtlViewport(browser, 390);

  await grant.fill('2');
  await row.getByRole('button', 'حفظ منحة Mosaic Mirror').tap();
  await expect(grant).toHaveValue('2');
});
