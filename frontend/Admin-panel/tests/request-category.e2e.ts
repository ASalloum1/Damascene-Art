import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #326: the review dialog's category field, as the owner picked it. Requests are seeded by
// backend/database/seeders/E2EProductRequestCategorySeeder.php:
// PR-000007 suggests «أقمشة دامسكو» (inactive) for a new card, PR-000009 moves the mirror to
// «إكسسوارات تراثية». categories.e2e.ts runs earlier on the same stack: it leaves those two, and
// deletes the mirror's seeded category, so the current one is read from the server. The approval goes to
// «مجموعة موسمية», a catalog seed category that no other Admin test counts.
const SUGGESTED = 'أقمشة دامسكو';
const CHOSEN = 'مجموعة موسمية';

test('an admin changes a branch request category during review and the new card carries it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/products?tab=requests');
  await browser.setViewport({ width: 1280, height: 800 });
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const reviewDialog = () => screen.getByRole('dialog', /مراجعة الطلب/);
  const picker = () => reviewDialog().getByLabel('التصنيف (اختياري)');

  // An addition sent before #326 has no category key (E2EOnlineManagerSeeder): it starts at
  // «غير مصنف» and says the branch suggested none, with nothing to restore.
  await main.getByRole('row').filter({ hasText: 'E2E Pending Online Brass Tray' }).getByRole('button', /مراجعة الطلب/).tap();
  await expect(picker()).toContainText('غير مصنف');
  await expect(reviewDialog()).toContainText('لم يقترح الفرع تصنيفاً');
  await expect(reviewDialog()).not.toContainText('اقتراح الفرع:');
  await expect(reviewDialog().getByRole('button', /^استعادة/)).toHaveCount(0);
  await reviewDialog().getByRole('button', 'إغلاق').tap();

  // An edit request names the product's current category beside the branch suggestion.
  const current = await browser.evaluate(async () => {
    const reply = await fetch('/api/admin/product-requests', { headers: { Accept: 'application/json' } });
    const request = (await reply.json()).data.requests.find((row) => row.number === 'PR-000009');
    return request.product.category?.name ?? 'غير مصنف';
  });
  await main.getByRole('row').filter({ hasText: 'PR-000009' }).getByRole('button', /مراجعة الطلب/).tap();
  await expect(picker()).toContainText('إكسسوارات تراثية');
  await expect(reviewDialog()).toContainText(`الحالي: ${current}`);
  await expect(reviewDialog()).toContainText('اقتراح الفرع: إكسسوارات تراثية');
  await reviewDialog().getByRole('button', 'إغلاق').tap();

  // A new card starts from the branch suggestion, marked as hidden.
  await main.getByRole('row').filter({ hasText: 'PR-000007' }).getByRole('button', /مراجعة الطلب/).tap();
  await expect(picker()).toContainText(SUGGESTED);
  await expect(picker()).toContainText('مخفي');
  const restore = () => reviewDialog().getByRole('button', 'استعادة اقتراح الفرع');
  await expect(restore()).toHaveCount(0);

  const choose = async (name: string) => {
    await picker().tap();
    await screen.getByRole('combobox', 'ابحث في التصنيفات').fill(name);
    await screen.getByRole('listbox').getByRole('option', new RegExp(`^${name}`)).tap();
    await expect(picker()).toContainText(name);
  };

  // A changed value can go back to the suggestion.
  await choose(CHOSEN);
  await restore().tap();
  await expect(picker()).toContainText(SUGGESTED);
  await expect(restore()).toHaveCount(0);

  await choose(CHOSEN);
  await reviewDialog().getByLabel('الاسم بالإنجليزية (اختياري)').fill('Polished Brass Tray');
  const limit = reviewDialog().getByLabel('أقصى كمية بالطلب');
  await expect(limit).toHaveValue('');
  await limit.fill('0');
  const [invalid] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/*/review'),
    reviewDialog().getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(invalid.status).toBe(422);
  const maximum = (await invalid.json()).global_order_limit;
  await expect(limit).toHaveAttribute('aria-invalid', 'true');
  await expect(reviewDialog().getByRole('alert')).toContainText(`الحد العام (${maximum})`);
  await limit.fill('2');
  await expect(limit).toHaveAttribute('aria-invalid', 'false');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/*/review'),
    reviewDialog().getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(response.status).toBe(200);
  const productId = (await response.json()).data.request.resolved_product.id;
  expect(productId).toBeGreaterThan(0);
  await expect(reviewDialog()).toHaveCount(0);

  // The server saved the reviewer's category on the new card, not the suggestion.
  const saved = await browser.evaluate(async (id: number) => {
    const reply = await fetch(`/api/admin/products/${id}`, { headers: { Accept: 'application/json' } });
    return (await reply.json()).data.product;
  }, productId);
  expect(saved.category?.name).toBe(CHOSEN);
  expect(saved.name_en).toBe('Polished Brass Tray');
  expect(saved.max_quantity_per_order).toBe(2);
});
