import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openFromRail } from './support/staffShell.ts';

// #321 (ADR 0043): a branch sells what its stock holds, with or without a category.
// E2EStockTransferSeeder puts the uncategorized «Stock Transfer Test Tray» in the
// Downtown branch with 3 units.
test('a store manager finds and sells an uncategorized product held in the branch stock', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const product = 'Stock Transfer Test Tray';
  const main = screen.getByRole('main');

  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  const seeded = await browser.evaluate(async (name) => {
    const response = await fetch(`/api/store-manager/pos/products?search=${encodeURIComponent(name)}`);
    const payload = await response.json();
    return payload.data.products.find((item) => item.name === name);
  }, product);
  expect(seeded.category).toBeNull();
  expect(seeded.available_quantity).toBe(3);

  await openFromRail(screen, 'بيع حضوري');
  await expect(main.getByRole('heading', 'البيع الحضوري', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const catalog = main.getByRole('region', 'منتجات الفرع');
  await catalog.getByLabel('البحث عن منتج بالاسم').fill(product);
  const result = catalog.getByRole('list', 'نتائج البحث عن المنتجات').getByRole('listitem').filter({ hasText: product });
  await expect(result).toHaveCount(1, { timeout: 10_000 });
  await expect(result.getByText('المتاح في الفرع 3', { exact: true })).toBeVisible();
  await expect(result).toContainText('QR-DA-009');

  const add = catalog.getByRole('button', `إضافة ${product}`);
  await expect(add).toBeEnabled({ timeout: 10_000 });
  await add.tap();
  await expect(main.getByRole('button', `حذف ${product} من الفاتورة`).first()).toBeAttached();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  const review = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  await review.getByRole('button', 'تثبيت البيع').tap();

  await expect(main.getByText('تم تثبيت البيع', { exact: false })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'بيع جديد').tap();
  await main.getByRole('region', 'منتجات الفرع').getByLabel('البحث عن منتج بالاسم').fill(product);
  await expect(result.getByText('المتاح في الفرع 2', { exact: true })).toBeVisible({ timeout: 10_000 });
});
