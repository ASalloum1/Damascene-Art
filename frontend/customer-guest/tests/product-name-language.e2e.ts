import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';

// #264: in the request flow a product shows its name in the interface language. Staff write
// the Arabic name and may add an English one, at most 70 characters (ProductNameTranslator::
// MAX_LENGTH). Without it the queue translates the Arabic name; this stack runs no queue
// worker, so the English interface shows the saved name, as when a translation fails.
// The products are this test's own: the demo catalog keeps its names (owner, 13 Dec 2026).
// They are deleted at the end, because the shop's other tests expect the seeded catalog.

const stamp = Date.now();
const arabicWithEnglish = `صينية نحاس محفورة ${stamp}`;
const englishBase = `Engraved Copper Tray, Round, 40 cm, ${stamp}`;
const englishName = `${englishBase} ${'A'.repeat(70 - englishBase.length - 1)}`;
const arabicOnly = `فانوس دمشقي نحاسي ${stamp}`;

async function signInAdmin(baseUrl: string) {
  const staff = createStaffJar(baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  return staff;
}

async function createProducts(staff, ids: number[]) {
  // An active category: customers never see the products of an inactive one (#324).
  const listed = await (await staff.request('/api/admin/categories')).json() as { data: { categories: Array<{ id: number; is_active: boolean }> } };
  const active = new Set(listed.data.categories.filter((category) => category.is_active).map((category) => category.id));
  const catalog = await (await staff.request('/api/admin/products')).json() as { data: { products: Array<{ category: { id: number } | null }> } };
  const categoryId = catalog.data.products.find((product) => product.category && active.has(product.category.id))?.category?.id;
  if (!categoryId) throw new Error('The seeded catalog has no active category to add the test products to.');

  for (const product of [{ name: arabicWithEnglish, name_en: englishName }, { name: arabicOnly }]) {
    const response = await staff.request('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...product, category_id: categoryId, price: 65, quantity: 3 }),
    });
    expect(response.status).toBe(201);
    ids.push((await response.json() as { data: { product: { id: number } } }).data.product.id);
  }
}

async function openForm({ app, browser }, language: 'ar' | 'en') {
  await app.open(`/?product-names=${language}`);
  await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
  await app.open('/custom-order');
}

test('the product list shows the English name in English and the saved name in Arabic', { session: 'customer' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');
  expect(englishName).toHaveLength(70);
  const staff = await signInAdmin(app.baseUrl);
  const ids: number[] = [];
  try {
    await createProducts(staff, ids);
    await checkNames({ app, browser, screen });
  } finally {
    for (const id of ids) {
      const removed = await staff.request(`/api/admin/products/${id}`, { method: 'DELETE' });
      expect(removed.status).toBe(200);
    }
  }
});

async function checkNames({ app, browser, screen }) {
  const main = screen.getByRole('main');

  // English: the staff's English name; the product without one keeps its saved name.
  await openForm({ app, browser }, 'en');
  await main.getByRole('button', /^A product to your specifications/).tap({ timeout: 10_000 });
  const line = main.getByRole('listitem').filter({ hasText: 'Product 1' });
  await line.getByRole('button', /^Product/).tap();
  let picker = screen.getByRole('dialog', 'Choose a product');
  await picker.getByLabel('Search products').fill(String(stamp));
  await expect(picker.getByRole('button', new RegExp(`^${englishName}`))).toBeVisible({ timeout: 10_000 });
  await expect(picker.getByRole('button', new RegExp(`^${arabicOnly}`))).toBeVisible();
  await expect(picker.getByText(arabicWithEnglish)).toHaveCount(0);

  // The chosen line names it in English too.
  await picker.getByRole('button', new RegExp(`^${englishName}`)).tap();
  await expect(picker).toHaveCount(0);
  await expect(line.getByRole('button', new RegExp(englishName))).toBeVisible();

  // Arabic: the saved name of both.
  await openForm({ app, browser }, 'ar');
  await main.getByRole('button', /^منتج بمواصفاتك/).tap({ timeout: 10_000 });
  await main.getByRole('listitem').filter({ hasText: 'المنتج 1' }).getByRole('button', /^المنتج/).tap();
  picker = screen.getByRole('dialog', 'اختر منتجاً');
  await picker.getByLabel('ابحث في المنتجات').fill(String(stamp));
  await expect(picker.getByRole('button', new RegExp(`^${arabicWithEnglish}`))).toBeVisible({ timeout: 10_000 });
  await expect(picker.getByRole('button', new RegExp(`^${arabicOnly}`))).toBeVisible();
  await expect(picker.getByText(englishName)).toHaveCount(0);
}
