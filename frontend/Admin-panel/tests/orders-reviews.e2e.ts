import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function waitForDeferred(signal: ReturnType<typeof deferred>, label: string) {
  const timeout = AbortSignal.timeout(15_000);
  return Promise.race([
    signal.promise,
    new Promise<never>((_, reject) => timeout.addEventListener(
      'abort',
      () => reject(new Error(`Timed out waiting for ${label}`)),
      { once: true },
    )),
  ]);
}

// Seeded by backend/database/seeders: Omar Khaled's order starts "pending"
// (shown as جديد) and holds two Damascus Lanterns; the catalog's sample
// reviews start "pending" (shown as بانتظار القرار).
const SEED = {
  orderCustomer: 'Omar Khaled',
  reviewText: 'Beautiful craftsmanship and premium finish.',
  orderProduct: 'Damascus Lantern',
};

test('an admin changes an order status, reviews content, and keeps scene results with their product', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  const nav = screen.getByRole('navigation');

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Orders list: GET /api/admin/orders.
  await nav.getByRole('button', 'طلبات الزبائن').tap();
  await screen.getByRole('tab', 'كل الطلبات').tap();
  await expect(main.getByRole('heading', 'إدارة الطلبات', { level: 1 })).toBeVisible();
  const orderRow = main.getByRole('row').filter({ hasText: SEED.orderCustomer });
  await expect(orderRow).toBeVisible({ timeout: 10_000 });
  await expect(orderRow).toContainText('ORD-');
  await expect(orderRow.getByText('جديد', { exact: true })).toBeVisible();

  const newTab = main.getByRole('tab', 'جديد', { exact: false });
  const shippedTab = main.getByRole('tab', 'تم الشحن', { exact: false });
  await newTab.tap();
  await expect(newTab).toHaveAttribute('aria-selected', 'true');
  await expect(shippedTab).toHaveAttribute('aria-selected', 'false');
  await expect(orderRow).toBeVisible();

  await shippedTab.tap();
  await expect(shippedTab).toHaveAttribute('aria-selected', 'true');
  await expect(orderRow).toHaveCount(0);

  const allTab = main.getByRole('tab', 'الكل', { exact: false });
  await allTab.tap();
  await expect(allTab).toHaveAttribute('aria-selected', 'true');
  await expect(orderRow).toBeVisible();

  // Details: GET /api/admin/orders/{order}; status: POST orders/{order}/status.
  await orderRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض التفاصيل').tap();
  const orderDialog = screen.getByRole('dialog');
  await expect(orderDialog.getByText(SEED.orderProduct)).toBeVisible({ timeout: 10_000 });
  await orderDialog.getByLabel('حالة الطلب').selectOption('تم الشحن');
  await orderDialog.getByRole('button', 'حفظ الحالة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(orderRow.getByText('تم الشحن', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Put the seeded status back for the tests that read it.
  await orderRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض التفاصيل').tap();
  await screen.getByRole('dialog').getByLabel('حالة الطلب').selectOption('جديد');
  await screen.getByRole('dialog').getByRole('button', 'حفظ الحالة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(orderRow.getByText('جديد', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Reviews list: GET /api/admin/reviews.
  // The sidebar button's name ends with a badge count that is still mock
  // (AdminLayout.jsx), so match the button by its text instead.
  await nav.getByRole('button').filter({ hasText: 'التقييمات والمراجعات' }).tap();
  await expect(main.getByRole('heading', 'إدارة التقييمات', { level: 1 })).toBeVisible();
  const reviewRow = main.getByRole('region', 'قائمة المراجعة').getByRole('button').filter({ hasText: SEED.reviewText });
  await expect(reviewRow).toBeVisible({ timeout: 10_000 });
  await reviewRow.tap();
  const reviewPanel = main.getByRole('article');
  await expect(reviewPanel).toContainText(SEED.reviewText);
  await expect(reviewPanel.getByText('بانتظار القرار', { exact: true })).toBeVisible();

  // Publish, then hide for a reason: POST /api/admin/reviews/{source}/{review}/status.
  await reviewPanel.getByRole('button', 'نشر').tap();
  await expect(reviewPanel.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await reviewPanel.getByRole('button', 'إخفاء').tap();
  await reviewPanel.getByRole('radio', 'تقييم مزيف').tap();
  await reviewPanel.getByRole('button', 'إخفاء التقييم').tap();
  await expect(reviewPanel.getByText('مخفي: تقييم مزيف', { exact: true })).toBeVisible({ timeout: 10_000 });

  const generationStarted = deferred();
  const releaseGeneration = deferred();
  const generationHandled = deferred();
  await browser.route('**/api/staff/scene/themes', (route) => route.fulfill({
    status: 200,
    json: { themes: [{ id: 'old_damascus_wall', name_en: 'Old Damascus', name_ar: 'دمشق القديمة' }] },
  }));
  await browser.route('**/api/staff/scene/marketing', async (route) => {
    generationStarted.resolve();
    await releaseGeneration.promise;
    await route.fulfill({
      status: 200,
      json: { id: 'e2e-stale-scene', image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/zX8AAAAASUVORK5CYII=' },
    });
    generationHandled.resolve();
  });

  await nav.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible();
  const chooseProduct = async (name: string) => {
    await main.getByLabel('ابحث عن منتج').fill(name);
    await main.getByRole('option', new RegExp(name)).tap();
  };
  // A chosen product replaces the search with its card; "Change product" clears it and brings the search back.
  const changeProduct = () => main.getByRole('button', 'تغيير المنتج').tap();
  await chooseProduct('Mosaic Mirror');
  const productSearch = main.getByLabel('ابحث عن منتج');
  await expect(productSearch).toHaveCount(0);
  await expect(main.getByText('Mosaic Mirror', { exact: true })).toBeVisible();
  expect(await browser.evaluate(() => document.activeElement?.textContent?.trim())).toBe('تغيير المنتج');
  await changeProduct();
  await expect(productSearch).toBeVisible();
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'ابحث عن منتج')).toBe(true);
  await productSearch.fill('Wooden Box');
  const woodenBoxOption = main.getByRole('option', /Wooden Box/);
  await expect(woodenBoxOption).toBeVisible();
  await woodenBoxOption.tap();
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await changeProduct();
  await productSearch.fill('Mosaic Mirror');
  await expect(main.getByRole('option', /Mosaic Mirror/)).toBeVisible();
  await main.getByRole('option', /Mosaic Mirror/).tap();
  await changeProduct();
  await productSearch.fill('Wooden Box');
  const keyboardOption = main.getByRole('option', /Wooden Box/);
  await expect(keyboardOption).toBeVisible();
  await productSearch.press('Tab');
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('option');
  await browser.keyboard.press('Enter');
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await changeProduct();
  await productSearch.fill('Wooden Box');
  await expect(keyboardOption).toBeVisible();
  await main.getByRole('button', 'اختيار النمط: دمشق القديمة').focus();
  await expect(main.getByRole('listbox')).toHaveCount(0);
  await chooseProduct('Mosaic Mirror');
  // Choosing a product resets the source to its primary photo, so the upload comes after the last choice.
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  const theme = main.getByRole('button', 'اختيار النمط: دمشق القديمة');
  await expect(theme).toBeVisible();
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');

  const generate = main.getByRole('button', 'توليد المشهد');
  await generate.tap();
  await waitForDeferred(generationStarted, 'Admin scene generation request');
  await changeProduct();
  await chooseProduct('Wooden Box');
  releaseGeneration.resolve();
  await waitForDeferred(generationHandled, 'Admin scene response release');
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toHaveCount(0);
});
