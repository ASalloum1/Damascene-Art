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
  await dialog.getByLabel('اسم الصنف').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('صندوق خشبي مطعّم بالصدف');
  await dialog.getByLabel('السعر المقترح').fill('85');
  await dialog.getByLabel('الكمية الواردة').fill('3');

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
