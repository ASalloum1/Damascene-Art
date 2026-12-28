import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openEditWindow } from './support/productWindows';

// #264: the add and edit windows of «إدارة المنتجات» take a card's optional English name,
// at most 70 characters (ProductNameTranslator::MAX_LENGTH), with the owner's naming rule
// (13 Dec 2026) as hints. They take its optional English description too (ADR 0038). The customer side is customer-guest/tests/product-name-language.e2e.ts.
const PHOTO = 'tests/fixtures/gallery-landscape.png';

async function openProducts({ app, browser, screen }) {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/?product-english-name=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/?product-english-name=ar');
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

async function storedEnglish(browser, productId: number) {
  return browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/products/${id}`, { headers: { Accept: 'application/json' } });
    const { name_en: name, details_en: description } = (await response.json()).data.product;
    return { name, description } as { name: string | null; description: string | null };
  }, productId);
}

test('an admin adds a card with an English name at the length limit and an English description, and changes both in the edit window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const stamp = Date.now();
  const name = `صينية نحاس محفورة ${stamp}`;
  const base = `Engraved Copper Tray, Round, 40 cm, ${stamp}`;
  const englishName = `${base} ${'A'.repeat(70 - base.length - 1)}`;
  expect(englishName).toHaveLength(70);

  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  await draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles([PHOTO]);
  await expect(draft.getByRole('article')).toHaveCount(1);
  await intake.getByLabel('اسم المنتج').fill(name);
  await expect(intake.getByText('نوع المنتج ثم المادة ثم السمة المميزة، من 3 إلى 7 كلمات.', { exact: false })).toBeVisible();
  const english = intake.getByLabel('الاسم بالإنجليزية (اختياري)');
  await expect(english).toHaveAttribute('dir', 'ltr');
  await expect(intake.getByText('إن تركته فارغاً، يترجم الموقع الاسم العربي تلقائياً.', { exact: false })).toBeVisible();
  // The field stops at the limit: a 71st character is not typed.
  await english.fill(`${englishName}B`);
  await expect(english).toHaveValue(englishName);
  await intake.getByLabel('السعر المعتمد').fill('65');
  await intake.getByLabel('أقصى كمية بالطلب').fill('3');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس محفور يدوياً');
  const englishDescription = intake.getByLabel('الوصف بالإنجليزية (اختياري)');
  await expect(englishDescription).toHaveAttribute('dir', 'ltr');
  await expect(intake.getByText('إن تركته فارغاً، يظهر الوصف العربي في الموقع الإنجليزي.')).toBeVisible();
  await englishDescription.fill('Copper, engraved by hand');
  await intake.getByLabel('الكمية المتاحة').fill('2');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add', { timeout: 60_000 }),
    intake.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  const productId = (await response.json()).data.request.resolved_product.id as number;
  expect(await storedEnglish(browser, productId)).toEqual({ name: englishName, description: 'Copper, engraved by hand' });

  // The edit window shows the English name and description, and saves new ones.
  await openEditWindow({ screen, main }, name);
  const edit = screen.getByRole('dialog', `تعديل المنتج وصوره: ${name}`);
  await expect(edit.getByLabel('الاسم بالإنجليزية (اختياري)')).toHaveValue(englishName);
  await expect(edit.getByLabel('الوصف بالإنجليزية (اختياري)')).toHaveValue('Copper, engraved by hand');
  const limit = edit.getByLabel('أقصى كمية بالطلب');
  await expect(limit).toHaveValue('3');
  await limit.fill('0');
  const [invalid] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}`),
    edit.getByRole('button', 'حفظ التعديلات').tap(),
  ]);
  expect(invalid.status).toBe(422);
  await expect(limit).toBeFocused();
  const maximum = (await invalid.json()).global_order_limit;
  expect(maximum).toBeGreaterThan(0);
  await limit.fill(String(maximum + 1));
  const [above] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}`),
    edit.getByRole('button', 'حفظ التعديلات').tap(),
  ]);
  expect(above.status).toBe(422);
  await expect(edit.getByRole('alert').filter({ hasText: `الحد العام (${maximum})` })).toBeVisible();
  await limit.fill('');
  await edit.getByLabel('الاسم بالإنجليزية (اختياري)').fill(`Engraved Copper Tray, Round, 30 cm ${stamp}`);
  await edit.getByLabel('الوصف بالإنجليزية (اختياري)').fill('Red copper, engraved by hand');
  // Categories are catalog-wide (ADR 0043): the window has no store field, and saves without one.
  await expect(edit.getByLabel('المتجر')).toHaveCount(0);
  const [saved] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}`, { timeout: 30_000 }),
    edit.getByRole('button', 'حفظ التعديلات').tap(),
  ]);
  expect(saved.status).toBe(200);
  expect((await saved.json()).data.product.max_quantity_per_order).toBeNull();
  await expect(edit).toBeHidden();
  expect(await storedEnglish(browser, productId)).toEqual({ name: `Engraved Copper Tray, Round, 30 cm ${stamp}`, description: 'Red copper, engraved by hand' });
});
