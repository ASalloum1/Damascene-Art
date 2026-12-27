import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  expect(viewport.documentWidth).toBeLessThanOrEqual(width);
}

test('an online manager controls global and per-product sales sources', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await expect(navigation.getByRole('link', 'طلبات العملاء')).toBeVisible();
  await expect(navigation.getByRole('link', 'بيع حضوري')).toHaveCount(0);
  await openFromRail(screen, 'إدارة المنتجات');
  // The approved products tab (#86) holds the sales sources: store switches, their order and per-product switches.
  const storeSection = main.getByRole('region', 'ظهور منتجات المتاجر أونلاين');
  await expect(storeSection.getByRole('heading', 'ظهور منتجات المتاجر أونلاين', { level: 2 })).toBeVisible({ timeout: 10_000 });
  await expectRtlViewport(browser, 1440);

  // #66: the position badge travels with each handle. Reload after each write
  // so an optimistic reorder cannot masquerade as saved server priority.
  const order = () => browser.evaluate(() => Array.from(document.querySelectorAll('button[aria-label^="أولوية "]'))
    .map((node) => node.getAttribute('aria-label')!.split('،')[0]));
  const before = await order();
  const warehouse = storeSection.getByRole('button', /^أولوية المستودع المركزي،/);
  await expect(warehouse).toHaveText('1');
  await warehouse.press('ArrowDown');
  await expect(warehouse).toHaveText('2');
  await browser.reload();
  await expect(warehouse).toHaveText('2');
  expect(await order()).toEqual([before[1], before[0], before[2]]);
  // Cross the pointer sensor's activation distance before moving onto the target.
  await warehouse.scrollIntoView();
  const [start, end] = await browser.evaluate(() => Array.from(document.querySelectorAll('button[aria-label^="أولوية "]'))
    .slice(1).map((button) => {
      const rect = button.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }));
  await browser.mouse.move(start.x, start.y);
  await browser.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await browser.mouse.move(start.x + (end.x - start.x) * step / 10, start.y + (end.y - start.y) * step / 10);
  }
  await browser.mouse.up();
  await expect(warehouse).toHaveText('3');
  await browser.reload();
  await expect(warehouse).toHaveText('3');
  expect(await order()).toEqual([before[1], before[2], before[0]]);

  // The approved catalog pages ten rows at a time (#86); search narrows it to the product under test.
  const search = main.getByLabel('بحث عن منتج أو رمز QR…');
  await search.fill('Fulfillment Test Bowl');
  // One total in the row; the places that hold it open behind it (#404).
  const allowance = async (product: string, count: number) => {
    const places = main.getByRole('row').filter({ hasText: product }).getByRole('button', new RegExp(`^مخزون ${product}: .*حسب الموقع$`));
    await places.tap();
    await expect(screen.getByRole('dialog', new RegExp(`^مخزون ${product}: `))).toContainText(`منحة المستودع ${count}`);
    await browser.keyboard.press('Escape');
    await expect(places).toBeFocused();
  };
  await allowance('Fulfillment Test Bowl', 0);
  await search.fill('Mosaic Mirror');
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(productRow).toContainText('8 قطع');
  // The warehouse's figure is the offered grant, never the warehouse's stock (ADR 0006).
  await allowance('Mosaic Mirror', 2);
  const branchToggle = storeSection.getByRole('switch', 'ظهور كل منتجات Damascene Art Downtown أونلاين');
  const productSource = () => screen.getByRole('dialog', 'Mosaic Mirror').getByRole('switch', 'ظهور Mosaic Mirror من Damascene Art Downtown أونلاين');
  const openDetails = () => productRow.getByRole('button', /^Mosaic Mirror/).tap();
  const closeDetails = () => screen.getByRole('dialog', 'Mosaic Mirror').getByRole('button', 'إغلاق').tap();

  // Stopping a whole branch asks first, with the question of the stores page (#404); the safe answer changes nothing.
  await branchToggle.tap();
  const stopQuestion = screen.getByRole('dialog', 'إيقاف البيع أونلاين');
  await expect(stopQuestion).toContainText('Damascene Art Downtown');
  await stopQuestion.getByRole('button', 'إلغاء').tap();
  await expect(branchToggle).toHaveAttribute('aria-checked', 'true');
  await expect(productRow).toContainText('8 قطع');
  await branchToggle.tap();
  await stopQuestion.getByRole('button', 'إيقاف').tap();
  await expect(stopQuestion).toHaveCount(0);
  await expect(branchToggle).toHaveAttribute('aria-checked', 'false');
  await expect(productRow).toContainText('5 قطع');
  // Hiding the store keeps the product's own choice: its switch is disabled, not cleared.
  await openDetails();
  await expect(productSource()).toBeDisabled();
  await closeDetails();

  // Selling again takes one press.
  await branchToggle.tap();
  await expect(productRow).toContainText('8 قطع');
  await openDetails();
  await expect(productSource()).toHaveAttribute('aria-checked', 'true');
  await productSource().tap();
  await expect(productSource()).toHaveAttribute('aria-checked', 'false');
  await closeDetails();
  await expect(productRow).toContainText('5 قطع');

  // The product-wide online switch (#86 «إخفاء/إظهار المنتج»).
  const productOnline = productRow.getByRole('switch', 'ظهور Mosaic Mirror أونلاين');
  await productOnline.tap();
  await expect(productOnline).toHaveAttribute('aria-checked', 'false');
  await productOnline.tap();
  await expect(productOnline).toHaveAttribute('aria-checked', 'true');

  // The Online Manager edits the card directly (#59 comment 7133833478), with no review request.
  await productRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const edit = screen.getByRole('dialog', 'تعديل المنتج وصوره: Mosaic Mirror');
  await edit.getByLabel('المادة والمواصفات').fill('مرآة فسيفساء بإطار خشبي');
  await edit.getByLabel('الاسم بالإنجليزية (اختياري)').fill('Wood Framed Mosaic Mirror');
  await edit.getByLabel('الوصف بالإنجليزية (اختياري)').fill('A mosaic mirror in a wooden frame');
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await expect(edit).toHaveCount(0, { timeout: 10_000 });
  await productRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  await expect(edit.getByLabel('الاسم بالإنجليزية (اختياري)')).toHaveValue('Wood Framed Mosaic Mirror');
  await expect(edit.getByLabel('الوصف بالإنجليزية (اختياري)')).toHaveValue('A mosaic mirror in a wooden frame');
  await edit.getByRole('button', 'إغلاق', { exact: true }).tap();
  await expect(productRow.getByRole('button', 'خيارات')).toBeFocused();
  await openDetails();
  await expect(screen.getByRole('dialog', 'Mosaic Mirror')).toContainText('مرآة فسيفساء بإطار خشبي');
  await closeDetails();

  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('link', 'الملف الشخصي').tap();
  await expect(main.getByRole('heading', 'Online Manager', { level: 2 })).toBeVisible();
  await expect(main.getByText('مدير متجر إلكتروني', { exact: true })).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByText('مدير متجر إلكتروني', { exact: true })).toBeVisible();
  await expectRtlViewport(browser, 390);

  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة الرئيسية').getByRole('link', 'إدارة المنتجات').tap();
  await expect(storeSection).toBeVisible();
  await expect(warehouse).toHaveText('3');
  await search.fill('Mosaic Mirror');
  await expect(productRow).toContainText('5 قطع');
  await expectRtlViewport(browser, 390);
});
