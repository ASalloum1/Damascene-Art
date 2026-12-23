import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #325: the online manager's add window carries the approved searchable category picker
// (feat/278-categories @ 11af3815, frontend/shared/CategoryPickerField.jsx). The list is the staff
// category list, and the chosen category is saved on the new card and shown in the staff catalog.
const PHOTO = 'tests/fixtures/product-request.png';
// The search matches the English name too (CategoryPickerField).
const CATEGORY = 'هدايا تقليدية';

test('an online manager adds a card in a category chosen from the searchable list', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Category Lantern ${Date.now()}`;

  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/store/?category-picker=ar-light');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const dialog = screen.getByRole('dialog', 'إضافة منتج جديد');
  await dialog.getByRole('region', 'صور المنتج').getByLabel('اختيار صور المعرض').setInputFiles([PHOTO]);
  await dialog.getByRole('tab', 'المعلومات').tap();
  await dialog.getByLabel('اسم المنتج').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('فانوس نحاسي مخرّم يدوياً');
  await dialog.getByLabel('السعر المقترح').fill('120');
  await dialog.getByLabel('أقصى كمية بالطلب').fill('2');
  await dialog.getByLabel('الكمية المتاحة').fill('2');

  // Empty by default: «غير مصنف». The list opens outside the window and searches by name.
  const picker = dialog.getByLabel('التصنيف (اختياري)');
  await expect(picker).toContainText('غير مصنف');
  await picker.tap();
  const list = screen.getByRole('listbox');
  await expect(list.getByRole('option', /^غير مصنف/)).toBeVisible();
  await screen.getByLabel('ابحث في التصنيفات').fill('Traditional');
  await expect(list.getByRole('option')).toHaveCount(1);
  await list.getByRole('option', new RegExp(`^${CATEGORY}`)).tap();
  await expect(picker).toContainText(CATEGORY);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/direct-add'),
    dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  const productId = (await response.json()).data.request.resolved_product.id;
  expect(productId).toBeGreaterThan(0);

  // Saved on the card: the staff catalog shows it, and the server holds it.
  await expect(dialog).toHaveCount(0);
  await main.getByRole('searchbox', 'بحث عن منتج أو رمز QR...').fill(product);
  await expect(main.getByRole('row').filter({ hasText: product })).toContainText(CATEGORY, { timeout: 10_000 });
  const saved = await browser.evaluate(async (id: number) => {
    const reply = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    return (await reply.json()).data.products.find((row) => row.id === id);
  }, productId);
  expect(saved).toMatchObject({ category: CATEGORY, max_quantity_per_order: 2 });
});

// #325: the online manager's card edit opens on the card's category and saves a new one at once.
test('an online manager changes a card category in the edit window', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = 'Wooden Box';

  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/store/');
  await browser.setViewport({ width: 1280, height: 800 });
  const readCategory = () => browser.evaluate(async (name: string) => {
    const reply = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    return (await reply.json()).data.products.find((row) => row.name === name)?.category ?? null;
  }, product);
  expect(await readCategory()).toBe('ديكور يدوي');

  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('searchbox', 'بحث عن منتج أو رمز QR...').fill(product);
  const row = main.getByRole('row').filter({ hasText: product });
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();

  const dialog = screen.getByRole('dialog', `تعديل المنتج وصوره: ${product}`);
  await dialog.getByRole('tab', 'المعلومات').tap();
  const picker = dialog.getByLabel('التصنيف (اختياري)');
  await expect(picker).toContainText('ديكور يدوي');
  // The seeded card has no details, which the form requires.
  await dialog.getByLabel('المادة والمواصفات').fill('صندوق خشب جوز محفور يدوياً');
  const limit = dialog.getByLabel('أقصى كمية بالطلب');
  await expect(limit).toHaveValue('');
  await limit.fill('0');
  await dialog.getByRole('tab', 'الصور والمشهد').tap();
  await dialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(dialog.getByRole('alert').filter({ hasText: 'الحد العام' })).toBeVisible();
  await expect(limit).toBeFocused();
  await limit.fill('1');
  await picker.tap();
  await screen.getByLabel('ابحث في التصنيفات').fill(CATEGORY);
  await screen.getByRole('listbox').getByRole('option', new RegExp(`^${CATEGORY}`)).tap();
  await expect(picker).toContainText(CATEGORY);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/products/*'),
    dialog.getByRole('button', 'حفظ التعديلات').tap(),
  ]);
  expect(response.status).toBe(200);
  expect((await response.json()).data.product.max_quantity_per_order).toBe(1);
  await expect(dialog).toHaveCount(0);
  await expect(main.getByRole('row').filter({ hasText: product })).toContainText(CATEGORY, { timeout: 10_000 });
  expect(await readCategory()).toBe(CATEGORY);
});
