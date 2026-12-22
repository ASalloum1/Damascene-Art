import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { directAdd } from './support/productWindows';

// #325: the card edit window carries the approved searchable category picker
// (feat/278-categories @ 11af3815, frontend/shared/ProductEditDialog.jsx). It opens on the card's
// category and saves the choice; «غير مصنف» clears it. The card ends uncategorized, so the
// category counts other Admin files read on this stack do not change.
const PHOTO = 'tests/fixtures/product-request.png';
const CATEGORY = 'إكسسوارات منزلية';

test('an admin changes a card category in the edit window and clears it again', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Edit Category ${Date.now()}`;
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/products');
  await browser.setViewport({ width: 1280, height: 800 });
  const id = await directAdd({ browser, screen, main }, product, [PHOTO]);
  const readCategory = () => browser.evaluate(async (productId: number) => {
    const reply = await fetch(`/api/admin/products/${productId}`, { headers: { Accept: 'application/json' } });
    return (await reply.json()).data.product.category?.name ?? null;
  }, id);
  expect(await readCategory()).toBeNull();

  const openEdit = async () => {
    await main.getByRole('searchbox', 'بحث عن منتج أو رمز QR...').fill(product);
    const row = main.getByRole('row').filter({ hasText: product });
    await expect(row).toBeVisible({ timeout: 10_000 });
    await row.getByRole('button', 'خيارات').tap();
    await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
    const dialog = screen.getByRole('dialog', `تعديل المنتج وصوره: ${product}`);
    await dialog.getByRole('tab', 'المعلومات').tap();
    return { dialog, picker: dialog.getByLabel('التصنيف (اختياري)') };
  };
  const save = async (dialog) => {
    const [response] = await Promise.all([
      browser.waitForResponse(`**/api/admin/products/${id}`),
      dialog.getByRole('button', 'حفظ التعديلات').tap(),
    ]);
    expect(response.status).toBe(200);
    await expect(dialog).toHaveCount(0);
  };

  let { dialog, picker } = await openEdit();
  await expect(picker).toContainText('غير مصنف');
  await picker.tap();
  await screen.getByLabel('ابحث في التصنيفات').fill(CATEGORY);
  await screen.getByRole('listbox').getByRole('option', new RegExp(`^${CATEGORY}`)).tap();
  await expect(picker).toContainText(CATEGORY);
  await save(dialog);
  expect(await readCategory()).toBe(CATEGORY);

  // Reopened, the window shows the saved category; «غير مصنف» clears it on the server.
  ({ dialog, picker } = await openEdit());
  await expect(picker).toContainText(CATEGORY);
  await picker.tap();
  await screen.getByRole('listbox').getByRole('option', /^غير مصنف/).tap();
  await expect(picker).toContainText('غير مصنف');
  await save(dialog);
  expect(await readCategory()).toBeNull();
});
