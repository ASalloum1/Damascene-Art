import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #326: a branch manager suggests a category in a new-product request, from the approved searchable
// picker (feat/278-categories @ 11af3815). The request carries it to the server; the product does
// not exist before the review.
const PHOTO = 'tests/fixtures/product-request.png';
const CATEGORY = 'هدايا تقليدية';

test('a branch manager sends a new product request with a suggested category', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Category Request ${Date.now()}`;

  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/store/');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('اختيار صور المعرض').setInputFiles([PHOTO]);
  await dialog.getByRole('tab', 'المعلومات').tap();
  await dialog.getByLabel('اسم المنتج').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('صندوق خشبي مطعّم بالصدف');
  await dialog.getByLabel('السعر المقترح').fill('85');
  await dialog.getByLabel('الكمية المتاحة').fill('3');

  const picker = dialog.getByLabel('التصنيف (اختياري)');
  await expect(picker).toContainText('غير مصنف');
  await picker.tap();
  await screen.getByLabel('ابحث في التصنيفات').fill(CATEGORY);
  await screen.getByRole('listbox').getByRole('option', new RegExp(`^${CATEGORY}`)).tap();
  await expect(picker).toContainText(CATEGORY);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    dialog.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(response.status).toBe(201);
  await expect(dialog).toHaveCount(0);

  // Read back from the server: the pending request holds the suggestion, and no card exists yet.
  const saved = await browser.evaluate(async (name: string) => {
    const reply = await fetch('/api/store-manager/product-requests', { headers: { Accept: 'application/json' } });
    const request = (await reply.json()).data.requests.find((row) => row.proposal?.name === name);
    return request ? { status: request.status, category: request.proposed_category?.name ?? null, product: request.resolved_product } : null;
  }, product);
  expect(saved).toEqual({ status: 'pending', category: CATEGORY, product: null });
});

// #326: an edit request suggests a category too. The edit window opens on the card's current
// category («ديكور يدوي» for the seeded Wooden Box); the request carries the new one, and the card
// keeps its category until a reviewer approves.
test('a branch manager suggests a new category in an edit request without changing the card', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = 'Wooden Box';

  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/store/');
  await browser.setViewport({ width: 1280, height: 800 });
  const readCard = () => browser.evaluate(async (name: string) => {
    const reply = await fetch('/api/store-manager/products', { headers: { Accept: 'application/json' } });
    const card = (await reply.json()).data.products.find((row) => row.name === name);
    return { id: card.id as number, category: card.category?.name ?? null };
  }, product);
  const before = await readCard();
  expect(before.category).toBe('ديكور يدوي');

  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('searchbox', 'بحث عن منتج أو رمز QR...').fill(product);
  const row = main.getByRole('row').filter({ hasText: product });
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'طلب تعديل').tap();

  const dialog = screen.getByRole('dialog', `طلب تعديل: ${product}`);
  await dialog.getByRole('tab', 'المعلومات').tap();
  const picker = dialog.getByLabel('التصنيف (اختياري)');
  await expect(picker).toContainText('ديكور يدوي');
  // The seeded card has no details, which the form requires.
  await dialog.getByLabel('المادة والمواصفات').fill('صندوق خشب جوز محفور يدوياً');
  await picker.tap();
  await screen.getByLabel('ابحث في التصنيفات').fill(CATEGORY);
  await screen.getByRole('listbox').getByRole('option', new RegExp(`^${CATEGORY}`)).tap();
  await expect(picker).toContainText(CATEGORY);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    dialog.getByRole('button', 'إرسال طلب التعديل').tap(),
  ]);
  expect(response.status).toBe(201);
  await expect(dialog).toHaveCount(0);

  // Read back from the server: a pending edit with the suggestion, and the card unchanged.
  const saved = await browser.evaluate(async (id: number) => {
    const reply = await fetch('/api/store-manager/product-requests', { headers: { Accept: 'application/json' } });
    const request = (await reply.json()).data.requests.find((row) => row.type === 'modification' && row.product?.id === id);
    return request ? { status: request.status, category: request.proposed_category?.name ?? null } : null;
  }, before.id);
  expect(saved).toEqual({ status: 'pending', category: CATEGORY });
  expect(await readCard()).toEqual(before);
});
