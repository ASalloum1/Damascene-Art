import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';

// Seeded by backend/database/seeders/E2ECategoriesSeeder.php, in saved order:
// شناتي جلد (2 products), نحاسيات (3), صناديق موزاييك (2), أقمشة دامسكو
// (inactive, 2), تحف صدفية (1), إكسسوارات تراثية (empty), then the catalog
// seed's categories; two products have no category («غير مصنف»).
// Approved design: feat/278-categories @ 11af3815 (#278, spec #320).
test('an admin adds, edits, reorders and deletes categories without losing a product', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const cards = main.getByRole('article');
  const card = (name: string) => cards.filter({ hasText: name });
  const strip = main.getByTestId('uncategorized-fixed-row');
  const toast = (text: string) => screen.getByRole('alert').filter({ hasText: text });
  // Other tests may leave products without a category, so the strip is read, not assumed.
  const stripCount = async () => {
    const text = (await strip.textContent()) ?? '';
    if (text.includes('منتجان')) return 2;
    if (text.includes('منتج واحد')) return 1;
    return Number(/(\d+) منتج/.exec(text)?.[1] ?? 0);
  };

  // The sidebar item opens the page at its own address.
  await app.open('/');
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'التصنيفات').tap();
  await expect(browser).toHaveURL(/\/categories$/);
  await expect(main.getByRole('heading', 'إدارة التصنيفات', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // Cards follow the saved order with #1, #2… and count every product, the inactive category's too.
  await expect(cards.first()).toContainText('شناتي جلد');
  await expect(cards.first()).toContainText('#1');
  await expect(card('نحاسيات')).toContainText('#2');
  await expect(card('نحاسيات')).toContainText('3 منتجات');
  await expect(card('أقمشة دامسكو')).toContainText('منتجان');
  await expect(card('أقمشة دامسكو').getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(card('تحف صدفية')).toContainText('بدون اسم إنجليزي');
  await expect(card('إكسسوارات تراثية')).toContainText('لا توجد منتجات');
  // «غير مصنف» is a fixed strip with its count: it has no edit, delete, switch or reorder control.
  await expect(strip).toContainText('غير مصنف');
  await expect(strip).toContainText(/منتج/);
  const uncategorized = await stripCount();
  expect(uncategorized).toBeGreaterThanOrEqual(2);
  await expect(strip.getByRole('button', /تعديل|حذف/)).toHaveCount(0);
  await expect(strip.getByRole('switch')).toHaveCount(0);

  // Add: «غير مصنف» and an existing name are refused with clear messages, then a new category is added last.
  await main.getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('غير مصنف');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add.getByRole('alert')).toHaveText('الاسم «غير مصنف» محجوز للمنتجات بلا تصنيف. اختر اسماً آخر.');
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('نحاسيات');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add.getByRole('alert')).toHaveText('يوجد تصنيف بهذا الاسم مسبقاً.');
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('فخاريات');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add).toHaveCount(0);
  // Toasts only inform: their one button is the plain close X.
  await expect(toast('أُضيف التصنيف «فخاريات».').getByRole('button')).toHaveCount(1);
  // A new category goes last; the card keeps its place while its form is open.
  const pottery = cards.last();
  await expect(pottery).toContainText('فخاريات');
  await expect(pottery).toContainText('لا توجد منتجات');

  // Edit both names on the card itself.
  await pottery.getByRole('button', 'تعديل').tap();
  await pottery.getByLabel('الاسم بالعربية').fill('فخاريات دمشقية');
  await pottery.getByLabel('الاسم بالإنجليزية (اختياري)').fill('Damascene Pottery');
  await pottery.getByRole('button', 'حفظ').tap();
  await expect(pottery).toContainText('فخاريات دمشقية');
  await expect(pottery).toContainText('Damascene Pottery');

  // Reorder mode changes nothing until «حفظ الترتيب»; «إلغاء» puts the order back.
  const enterReorder = () => main.getByRole('button', 'وضع إعادة الترتيب').tap();
  const reorder = main.getByRole('region', 'وضع إعادة الترتيب');
  await enterReorder();
  await reorder.getByRole('button', 'تحريك نحاسيات للأعلى').tap();
  await expect(reorder.getByRole('button', /^اسحب /).first()).toHaveAttribute('aria-label', 'اسحب نحاسيات');
  await reorder.getByRole('button', 'إلغاء').tap();
  await expect(cards.first()).toContainText('شناتي جلد');
  await browser.reload();
  await expect(cards.first()).toContainText('شناتي جلد', { timeout: 15_000 });

  await enterReorder();
  await reorder.getByRole('button', 'تحريك نحاسيات للأعلى').tap();
  await reorder.getByRole('button', 'حفظ الترتيب').tap();
  await expect(toast('تم حفظ ترتيب ظهور التصنيفات في المتجر.')).toBeVisible();
  await expect(cards.first()).toContainText('نحاسيات');
  await expect(cards.first()).toContainText('#1');
  await browser.reload();
  await expect(cards.first()).toContainText('نحاسيات', { timeout: 15_000 });
  await expect(card('شناتي جلد')).toContainText('#2');

  // Delete with a move to another category: one confirmation moves the products, then deletes.
  await card('صناديق موزاييك').getByRole('button', 'حذف').tap();
  const remove = screen.getByRole('dialog', 'حذف التصنيف');
  await expect(remove).toContainText('يحتوي هذا التصنيف حالياً على منتجين.');
  await remove.getByLabel('نقل المنتجات (2) إلى').selectOption({ label: 'تحف صدفية (1)' });
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(remove).toHaveCount(0);
  await expect(card('صناديق موزاييك')).toHaveCount(0);
  await expect(card('تحف صدفية')).toContainText('3 منتجات');

  // Delete with the default move to «غير مصنف»: the strip's count grows by the moved products.
  await card('تحف صدفية').getByRole('button', 'حذف').tap();
  await expect(remove.getByLabel('نقل المنتجات (3) إلى')).toHaveValue('');
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(remove).toHaveCount(0);
  await expect(card('تحف صدفية')).toHaveCount(0);
  await expect.poll(stripCount).toBe(uncategorized + 3);

  // An empty category deletes with a simple confirmation.
  await card('فخاريات دمشقية').getByRole('button', 'حذف').tap();
  await expect(remove).toContainText('فارغ (0 منتجات)');
  await remove.getByRole('button', 'حذف التصنيف').tap();
  await expect(card('فخاريات دمشقية')).toHaveCount(0);

  // The count opens the category's products in the catalog.
  await card('نحاسيات').getByRole('button', '3 منتجات').tap();
  await expect(browser).toHaveURL(/\/products/);
  await expect(main.getByRole('row').filter({ hasText: 'صينية نحاس محفورة، دائرية 40 سم' })).toBeVisible({ timeout: 15_000 });

  // English reads left to right with 0-9 digits, and the strip keeps the fixed bucket's English name.
  await app.open('/categories');
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByRole('heading', 'Category Management', { level: 1 })).toBeVisible({ timeout: 15_000 });
  expect(await browser.evaluate(() => document.documentElement.dir)).toBe('ltr');
  await expect(cards.first()).toContainText('Copperware');
  await expect(cards.first()).toContainText('#1');
  await expect(strip).toContainText('Uncategorized');
  await expect(strip).toContainText(`${uncategorized + 3} products`);
  expect(await browser.evaluate(() => /[٠-٩]/.test(document.querySelector('main')?.textContent ?? ''))).toBe(false);
  await choosePreference(screen, 'Language', 'العربية');
});
