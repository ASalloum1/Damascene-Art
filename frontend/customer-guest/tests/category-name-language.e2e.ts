import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';

// #327: a category shows its name in the interface language: the staff's English name, else
// the stored translation of its Arabic name, else the Arabic name. The stack runs no queue
// worker and no model, so backend/database/seeders/E2ECustomerCategoryNamesSeeder.php stores
// the translation of «نحاسيات يدوية» and leaves «فوانيس نحاسية» without one, as when a
// translation fails. Both categories are empty, so this test adds a product to each and
// deletes them at the end: the shop's other tests expect the seeded catalog.

const TRANSLATED = 'نحاسيات يدوية';
const ENGLISH = 'Handmade Copperware';
const UNTRANSLATED = 'فوانيس نحاسية';
const stamp = Date.now();
// Product names that do not repeat their category's name.
const PRODUCTS = { [TRANSLATED]: `صينية مطروقة ${stamp}`, [UNTRANSLATED]: `فانوس معلّق ${stamp}` };
const LANTERN = 'Hanging Brass Lantern';

async function addProducts(baseUrl: string) {
  const staff = createStaffJar(baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const listed = await (await staff.request('/api/admin/categories')).json() as { data: { categories: Array<{ id: number; name: string }> } };
  const ids: number[] = [];
  for (const category of [TRANSLATED, UNTRANSLATED]) {
    const categoryId = listed.data.categories.find((row) => row.name === category)?.id;
    if (!categoryId) throw new Error(`The seeded category ${category} is missing.`);
    const response = await staff.request('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: PRODUCTS[category], name_en: category === UNTRANSLATED ? LANTERN : null,
        category_id: categoryId, price: 150.5, quantity: 3,
      }),
    });
    expect(response.status).toBe(201);
    ids.push((await response.json() as { data: { product: { id: number } } }).data.product.id);
  }
  return { staff, ids };
}

async function useLanguage({ app, browser }, language: 'ar' | 'en', path: string) {
  await app.open(`/?category-names=${language}`);
  await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
  await app.open(path);
}

test('categories show their English name in English and the Arabic name otherwise', async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');
  const { staff, ids } = await addProducts(app.baseUrl);
  try {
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
  const card = (name: string) => main.getByRole('link', name, { exact: true });
  const details = (name: string) => main.getByRole('article').filter({ hasText: name });

  // English home cards: the translation; the category without one keeps its Arabic name.
  await useLanguage({ app, browser }, 'en', '/');
  await expect(card(ENGLISH)).toBeVisible({ timeout: 15_000 });
  await expect(card(UNTRANSLATED)).toBeVisible();
  await expect(card(TRANSLATED)).toHaveCount(0);

  // The shop's category filter.
  await app.open('/shop');
  const filters = main.getByRole('complementary', 'Filters');
  await filters.getByRole('button', 'Category All categories').tap();
  await expect(filters.getByLabel(ENGLISH, { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(filters.getByLabel(UNTRANSLATED, { exact: true })).toBeVisible();
  await expect(filters.getByLabel(TRANSLATED, { exact: true })).toHaveCount(0);
  // Product and category each fall back independently. Equal old and current prices appear once.
  await expect(details(LANTERN)).toContainText(UNTRANSLATED);
  await expect(details(LANTERN).getByText('$150.50')).toHaveCount(1);
  await expect(details(PRODUCTS[TRANSLATED])).toContainText(ENGLISH);

  // The category page title and its product card's category line.
  await app.open('/categories');
  await card(ENGLISH).tap({ timeout: 15_000 });
  await expect(main.getByRole('heading', ENGLISH, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const product = details(PRODUCTS[TRANSLATED]);
  await expect(product).toContainText(ENGLISH);
  await expect(product).not.toContainText(TRANSLATED);
  // The product page's breadcrumb names the category the same way.
  await product.tap();
  const trail = main.getByRole('navigation', 'Breadcrumb');
  await expect(trail.getByRole('button', ENGLISH, { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(trail).not.toContainText(TRANSLATED);

  // Arabic: every place shows the Arabic name.
  await useLanguage({ app, browser }, 'ar', '/');
  await expect(card(TRANSLATED)).toBeVisible({ timeout: 15_000 });
  await expect(card(ENGLISH)).toHaveCount(0);
  await app.open('/shop');
  const arabicFilters = main.getByRole('complementary', 'الفلاتر');
  await arabicFilters.getByRole('button', 'التصنيف كل التصنيفات').tap();
  await expect(arabicFilters.getByLabel(TRANSLATED, { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(arabicFilters.getByLabel(ENGLISH, { exact: true })).toHaveCount(0);
  await expect(details(PRODUCTS[UNTRANSLATED])).toContainText(UNTRANSLATED);
  await app.open('/categories');
  await card(TRANSLATED).tap({ timeout: 15_000 });
  await expect(main.getByRole('heading', TRANSLATED, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const arabicProduct = details(PRODUCTS[TRANSLATED]);
  await expect(arabicProduct).toContainText(TRANSLATED);
  await expect(arabicProduct).not.toContainText(ENGLISH);
}
