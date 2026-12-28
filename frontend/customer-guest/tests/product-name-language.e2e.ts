import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { chooseCustomOrder, productButton } from './support/customOrderForm.ts';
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
  const option = (name: string) => picker.getByRole('button').filter({ hasText: name });

  // English: the staff's English name; the product without one keeps its saved name.
  await openForm({ app, browser }, 'en');
  await main.getByRole('button', /One, as you describe it/).tap({ timeout: 10_000 });
  const line = main.getByRole('group', 'Product 1', { exact: true });
  await line.getByRole('button', /^Or choose a product like it from the shop/).tap();
  let picker = screen.getByRole('dialog', 'Which product do we start from?');
  await picker.getByLabel('Search products').fill(String(stamp));
  await expect(option(englishName)).toBeVisible({ timeout: 10_000 });
  await expect(option(arabicOnly)).toBeVisible();
  await expect(option(arabicWithEnglish)).toHaveCount(0);

  // The chosen product is named in English too.
  await option(englishName).tap();
  await expect(picker).toHaveCount(0);
  await expect(line.getByRole('button', /Change the product$/)).toContainText(englishName);

  // Arabic: the saved name of both.
  await openForm({ app, browser }, 'ar');
  await chooseCustomOrder(main);
  // What was chosen in English is still chosen, by its Arabic name.
  await expect(productButton(main, 1)).toContainText(arabicWithEnglish);
  await productButton(main, 1).tap();
  picker = screen.getByRole('dialog', 'من أي منتج نبدأ؟');
  await picker.getByLabel('ابحث في المنتجات').fill(String(stamp));
  await expect(option(arabicWithEnglish)).toBeVisible({ timeout: 10_000 });
  await expect(option(arabicOnly)).toBeVisible();
  await expect(option(englishName)).toHaveCount(0);
}
