import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('a store manager confirms a negotiated POS sale and prints its receipt', async ({ app, screen, browser }) => {
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');

  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'البيع الحضوري').tap();
  await expect(main.getByRole('heading', 'البيع الحضوري', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeVisible();
  await app.screenshot('pos-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('aside')?.getBoundingClientRect();
    return bounds && (bounds.right <= 0 || bounds.left >= window.innerWidth);
  })).toBe(true);
  await app.screenshot('pos-mobile');
  const quickAdd = main.getByRole('region', 'إضافة سريعة من الكتالوج');
  await quickAdd.getByLabel('البحث عن منتج بالاسم').fill('Mosaic Mirror');

  const addMirror = quickAdd.getByRole('button', 'إضافة Mosaic Mirror');
  await expect(addMirror).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('المتاح في الفرع ٣')).toBeVisible();
  await addMirror.tap();
  await addMirror.tap();
  await expect(main.getByText('٢ قطعة')).toBeVisible();
  await expect(main.getByText('Mosaic Mirror × ٢')).toBeVisible();
  await app.screenshot('pos-mobile-cart');
  await main.getByText('تعديل الكميات أو حذف صنف').tap();
  const cartEditor = main.getByRole('group', 'تعديل بنود الفاتورة');
  await cartEditor.getByRole('button', 'إنقاص كمية Mosaic Mirror').tap();
  await expect(main.getByText('Mosaic Mirror × ١')).toBeVisible();
  await cartEditor.getByRole('button', 'زيادة كمية Mosaic Mirror').tap();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();

  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByLabel('سعر البيع المتفق عليه لـ Mosaic Mirror')).toBeVisible();
  await dialog.getByLabel('سعر البيع المتفق عليه لـ Mosaic Mirror').fill('80');
  await dialog.getByLabel('الإجمالي المتفق عليه').fill('150');
  await expect(dialog.getByText('١٥٠ $', { exact: true })).toBeVisible();
  await dialog.getByRole('button', 'تثبيت البيع').tap();

  await expect(main.getByText('تم تثبيت البيع', { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Mosaic Mirror', { exact: true })).toBeVisible();
  await expect(main.getByText('٢ × ٨٠ $', { exact: true })).toBeVisible();
  await expect(main.getByText('١٥٠ $', { exact: true })).toBeVisible();
  await expect(main.getByText('فاتورة بيع حضوري', { exact: true })).toBeVisible();
  await app.screenshot('pos-mobile-receipt');
  await main.getByRole('button', 'طباعة الفاتورة').tap();
  await main.getByRole('button', 'بيع جديد').tap();
  await main.getByRole('region', 'إضافة سريعة من الكتالوج').getByLabel('البحث عن منتج بالاسم').fill('Mosaic Mirror');
  await expect(main.getByText('المتاح في الفرع ١')).toBeVisible();
});
