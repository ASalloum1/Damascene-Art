import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { card, cardNames, kindButton, kindList, productLink } from './support/shop.ts';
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
  const kinds = async (shown: string[], hidden: string) => {
    await kindButton(screen).tap({ timeout: 15_000 });
    for (const name of shown) await expect(kindList(screen).getByRole('link', new RegExp(`^${name}`))).toBeVisible({ timeout: 15_000 });
    await expect(kindList(screen).getByRole('link', new RegExp(hidden))).toHaveCount(0);
  };

  // English, the lists of the home page and of the shop: the translation; the category without one keeps its Arabic name.
  await useLanguage({ app, browser }, 'en', '/');
  await kinds([ENGLISH, UNTRANSLATED], TRANSLATED);
  await app.open('/shop');
  await kinds([ENGLISH, UNTRANSLATED], TRANSLATED);
  // Equal old and current prices appear once.
  await expect(card(browser, LANTERN).getByText('$150.50')).toHaveCount(1);
  await expect(card(browser, PRODUCTS[UNTRANSLATED])).toHaveCount(0);
  // The chosen category names the page and the button of the list.
  await kindList(screen).getByRole('link', new RegExp(`^${ENGLISH}`)).tap();
  await expect(main.getByRole('heading', ENGLISH, { level: 1 })).toBeVisible();
  await expect(kindButton(screen)).toHaveText(`Category: ${ENGLISH}`);
  await expect(cardNames(browser)).toHaveText([PRODUCTS[TRANSLATED]]);

  // The page of the categories, the page of one, and the category over the name on the product's page.
  await app.open('/categories');
  await main.getByRole('link', new RegExp(`^${ENGLISH}`)).tap({ timeout: 15_000 });
  await expect(main.getByRole('heading', ENGLISH, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main).not.toContainText(TRANSLATED);
  await productLink(main, PRODUCTS[TRANSLATED]).tap();
  await expect(main.getByRole('link', ENGLISH, { exact: true })).toHaveAttribute('href', /^\/categories\/\d+$/, { timeout: 15_000 });
  await expect(main).not.toContainText(TRANSLATED);

  // Arabic: every place shows the Arabic name.
  await useLanguage({ app, browser }, 'ar', '/');
  await kinds([TRANSLATED, UNTRANSLATED], ENGLISH);
  await app.open('/shop');
  await kinds([TRANSLATED, UNTRANSLATED], ENGLISH);
  await expect(card(browser, PRODUCTS[UNTRANSLATED])).toBeVisible();
  await app.open('/categories');
  await main.getByRole('link', new RegExp(`^${TRANSLATED}`)).tap({ timeout: 15_000 });
  await expect(main.getByRole('heading', TRANSLATED, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main).not.toContainText(ENGLISH);
  await productLink(main, PRODUCTS[TRANSLATED]).tap();
  await expect(main.getByRole('link', TRANSLATED, { exact: true })).toBeVisible({ timeout: 15_000 });
}
