import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { customerRequest, emptyCart } from './support/customer-api.ts';
import { cardNames, kindButton, kindList, productLink } from './support/shop.ts';
import { createStaffJar } from './support/staff-jar.mjs';

// Seeded by backend/database/seeders/E2ECustomerInactiveCategorySeeder.php: «أقمشة موقوفة» is
// inactive and holds one product that would otherwise sell online. An inactive category hides
// itself and its products from the storefront until an admin turns it back on (#324, spec #320).
// Each test that reactivates it turns it off again, so the stack ends as it was seeded.
const CATEGORY = 'أقمشة موقوفة';
const PRODUCT = 'E2E Paused Brocade Scarf';
const NO_CATEGORY = 'لم نجد هذه الفئة';
const NO_PRODUCT = 'لم نجد هذا المنتج';
// The cart's word for a kept line with nothing left to order (#320 story 25).
const UNAVAILABLE = /هذا المنتج غير متوفر حالياً\. احذفه من السلة لتأكيد الطلب\./;

type Staff = ReturnType<typeof createStaffJar>;

async function signInAdmin(baseUrl: string): Promise<Staff> {
  const staff = createStaffJar(baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  return staff;
}

async function pausedCategory(staff: Staff): Promise<{ categoryId: number; productId: number }> {
  const response = await staff.request('/api/admin/categories');
  const body = await response.json() as { data: { categories: Array<{ id: number; name: string; preview_products: Array<{ id: number; name: string }> }> } };
  const category = body.data.categories.find((item) => item.name === CATEGORY);
  const product = category?.preview_products.find((item) => item.name === PRODUCT);
  if (!response.ok || !category || !product) throw new Error(`Seeded category «${CATEGORY}» was not found (${response.status}).`);
  return { categoryId: category.id, productId: product.id };
}

async function setActive(staff: Staff, categoryId: number, active: boolean): Promise<void> {
  const response = await staff.request(`/api/admin/categories/${categoryId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: CATEGORY, is_active: active }),
  });
  if (!response.ok) throw new Error(`Setting «${CATEGORY}» active=${active} answered ${response.status}.`);
}

test('an inactive category and its products are hidden, and their links show the 404 page', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const staff = await signInAdmin(app.baseUrl);
  const { categoryId, productId } = await pausedCategory(staff);
  const expectNotFound = async (what: string, tab: string) => {
    await expect(main.getByRole('heading', what, { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(browser).toHaveTitle(`${tab} (404) | Damascene Art`);
  };
  const kind = (name: string) => kindList(screen).getByRole('link', new RegExp(`^${name}`));

  // Home: the category has no line in the list, beside the visible ones.
  await app.open('/');
  await kindButton(screen).tap({ timeout: 15_000 });
  await expect(kind('مجموعة موسمية')).toBeVisible();
  await expect(kind(CATEGORY)).toHaveCount(0);

  // Search (the shop's list endpoint): the product is not found.
  await app.open(`/search?q=${encodeURIComponent('Brocade Scarf')}`);
  await expect(main.getByRole('status').filter({ hasText: 'لم نجد شيئاً' })).toBeVisible({ timeout: 10_000 });
  await expect(cardNames(browser)).toHaveCount(0);

  // A link to the inactive category, to a deleted one, and to the product: a page that says what is missing, at the same address.
  await app.open(`/categories/${categoryId}`);
  await expectNotFound(NO_CATEGORY, 'الفئة غير موجودة');
  await expect(browser).toHaveURL(`/categories/${categoryId}`);
  await app.open('/categories/999999');
  await expectNotFound(NO_CATEGORY, 'الفئة غير موجودة');
  await app.open(`/products/${productId}`);
  await expectNotFound(NO_PRODUCT, 'المنتج غير موجود');
  await expect(main.getByText(PRODUCT)).toHaveCount(0);

  // Reactivated, everything comes back: the line at home, the category page and the product page.
  await setActive(staff, categoryId, true);
  try {
    await app.open('/');
    await kindButton(screen).tap({ timeout: 15_000 });
    await expect(kind(CATEGORY)).toBeVisible();
    await app.open(`/categories/${categoryId}`);
    await expect(productLink(main, PRODUCT)).toBeVisible({ timeout: 10_000 });
    await app.open(`/products/${productId}`);
    await expect(main.getByRole('heading', PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByRole('heading', NO_PRODUCT)).toHaveCount(0);
  } finally {
    await setActive(staff, categoryId, false);
  }
});

test('a missing category goes straight to the page that says so, never showing its title over nothing', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/categories');
  await expect(main.getByRole('heading', 'ماذا نبيع؟', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // Watch every DOM change while the app goes to a deleted category: its page may stand there without a
  // name while it loads, but not as a category without products before the other page replaces it.
  await browser.evaluate(() => {
    const page = window as unknown as { emptyCategories: number };
    page.emptyCategories = 0;
    new MutationObserver(() => {
      if (document.querySelector('.kd-name') && !document.querySelector('main [aria-busy="true"]')) page.emptyCategories += 1;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    window.history.pushState(null, '', '/categories/999999');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(main.getByRole('heading', NO_CATEGORY)).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => (window as unknown as { emptyCategories: number }).emptyCategories)).toBe(0);
});

test('a saved product of a paused category is unavailable in the cart and back in the wishlist on reactivation', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const staff = await signInAdmin(app.baseUrl);
  const { categoryId, productId } = await pausedCategory(staff);

  await app.open('/');
  await setActive(staff, categoryId, true);
  let wishId: number | null = null;
  try {
    const wished = await customerRequest(browser, '/api/customers/wish-lists', 'POST', { product_id: productId });
    expect(wished.status).toBe(201);
    wishId = wished.body?.data?.wish_list?.id ?? null;
    const added = await customerRequest(browser, '/api/customers/product-carts', 'POST', { product_id: productId, count: 1 });
    expect(added.status).toBe(201);

    // Paused: the cart keeps the line but marks it unavailable, and the wishlist hides it.
    await setActive(staff, categoryId, false);
    await app.open('/cart');
    await expect(main.getByText(PRODUCT).first()).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(UNAVAILABLE)).toBeVisible();
    // The unavailable line shows no price, and the server leaves it out of the totals (#375).
    await expect(browser.locator('main .lines')).not.toContainText('$');
    await expect(main.getByRole('complementary', 'الحساب').getByText('$0', { exact: true })).toHaveCount(2);
    await app.open('/wishlist');
    await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(PRODUCT)).toHaveCount(0);

    // Reactivated: the saved wishlist item is back and the cart line can be ordered again.
    await setActive(staff, categoryId, true);
    await app.open('/wishlist');
    await expect(main.getByRole('heading', PRODUCT)).toBeVisible({ timeout: 10_000 });
    await app.open('/cart');
    await expect(main.getByText(PRODUCT).first()).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(UNAVAILABLE)).toHaveCount(0);
  } finally {
    await setActive(staff, categoryId, true);
    const list = await customerRequest(browser, '/api/customers/wish-lists');
    for (const row of list.body?.data?.wish_lists ?? []) {
      if (row.product_id === productId || row.product?.id === productId || row.id === wishId) {
        await customerRequest(browser, `/api/customers/wish-lists/${row.id}`, 'DELETE');
      }
    }
    await emptyCart(browser);
    await setActive(staff, categoryId, false);
  }
});
