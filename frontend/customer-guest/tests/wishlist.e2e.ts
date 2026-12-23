import { checkPurchaseRow } from './support/purchase-row.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Locator, Screen } from 'e2e';
import { toast } from './support/toast.ts';

// Rama (customer1@example.com, CustomerActivitySeeder.php) keeps the Copper Tray
// in her wishlist, which customer-session-lifecycle.e2e.ts reads. Each test here
// adds a product and removes it again, so her list ends as it started.
const MIRROR = { name: 'Mosaic Mirror', page: 'الصفحة 2' };
const WISHLIST_ROW = '**/api/customers/wish-lists/*';
const WISHLIST = '**/api/customers/wish-lists';

// A heart's label names the product and what a press does, so it also says what the wishlist holds.
const emptyHeart = (main: Locator, name: string) => main.getByRole('button', `إضافة ${name} إلى المفضلة`);
const fullHeart = (main: Locator, name: string) => main.getByRole('button', `إزالة ${name} من المفضلة`);

test('a guest stays on the product with an English wishlist sign-in notice', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await app.open('/shop');
  const main = screen.getByRole('main');
  await main.getByRole('link', 'Wooden Box').tap();
  await expect(main.getByRole('heading', 'Wooden Box', { level: 1 })).toBeVisible();
  await main.getByRole('button', 'Add to wishlist', { exact: true }).first().tap();
  await expect(toast(screen, 'Sign in to save products to your wishlist.').getByRole('button', 'Close')).toBeVisible();
  await expect(browser).toHaveURL(/\/products\/\d+$/);
});

test('only the product action waits for the initial wishlist read', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const held = Promise.withResolvers<void>();
  await browser.route(WISHLIST, async (route) => {
    await held.promise;
    await route.fallback();
  });
  try {
    await app.open('/shop');
    await expect(emptyHeart(main, 'Copper Tray')).toBeEnabled();
    await main.getByRole('link', 'Copper Tray').tap();
    await expect(main.getByRole('button', 'أضف للمفضلة')).toBeDisabled();
  } finally {
    held.resolve();
  }
  await expect(main.getByRole('button', 'في المفضلة')).toBeEnabled();
});

test('an expired session shows the sign-in notice on the first wishlist change', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop');
  await main.getByRole('link', 'Wooden Box').tap();
  const button = main.getByRole('button', 'أضف للمفضلة');
  await expect(button).toBeEnabled();
  await browser.route(WISHLIST, (route) => route.request.method === 'POST'
    ? route.fulfill({ status: 401, json: { message: 'Unauthenticated.' } }) : route.fallback());
  await button.tap();
  await expect(toast(screen, 'سجّل الدخول لتحفظ المنتجات في المفضلة.')).toBeVisible();
  await expect(toast(screen, 'تعذّرت إضافة المنتج')).toHaveCount(0);
});

test('a failed product wishlist read offers a retry before changing a saved heart', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(WISHLIST, (route) => route.fulfill({ status: 503, json: { message: 'internal failure' } }));
  await app.open('/shop');
  await main.getByRole('link', 'Copper Tray').tap();
  const error = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المفضلة' });
  await expect(error).toBeVisible();
  await expect(main.getByRole('button', 'أضف للمفضلة')).toBeDisabled();
  await expect(main.getByRole('button', 'أضف للسلة')).toBeEnabled();
  await browser.unroute(WISHLIST);
  await error.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('button', 'في المفضلة')).toHaveAttribute('aria-pressed', 'true');
  await expect(error).toHaveCount(0);
});

for (const language of ['ar', 'en']) {
  test(`product wishlist in ${language} keeps the saved state across failures, busy taps and reloads`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const english = language === 'en';
    const main = screen.getByRole('main');
    await browser.setViewport({ width: 390, height: 844 });
    await browser.addInitScript((lang) => {
      if (location.origin === 'null') return;
      localStorage.setItem('damascene.auth.customer.language.v1', lang);
      localStorage.setItem('damascene.auth.customer.theme.v1', lang === 'ar' ? 'dark' : 'light');
    }, language);
    await app.open('/shop');
    const name = english ? 'Ceramic Vase' : 'Wooden Box';
    await main.getByRole('link', name).tap();
    const heading = main.getByRole('heading', name, { level: 1 });
    await expect(heading).toBeVisible();
    const productId = await browser.evaluate(() => Number(location.pathname.split('/').pop()));
    let rowId: number | undefined;
    for (const saving of [true, false]) {
      const label = english ? (saving ? 'Add to wishlist' : 'In wishlist') : (saving ? 'أضف للمفضلة' : 'في المفضلة');
      const button = main.getByRole('button', label, { exact: true }).first();
      const path = saving ? WISHLIST : WISHLIST_ROW;
      const method = saving ? 'POST' : 'DELETE';
      await expect(button).toBeEnabled();
      await expect(button).toHaveAttribute('aria-pressed', String(!saving));
      await browser.route(path, (route) => route.request.method === method
        ? route.fulfill({ status: 500, json: { message: 'internal failure' } }) : route.fallback());
      await button.tap();
      const error = english
        ? (saving ? 'Could not add the product to your wishlist. Try again.' : 'Could not remove the product from your wishlist. Try again.')
        : (saving ? 'تعذّرت إضافة المنتج إلى المفضلة، حاول مرة أخرى.' : 'تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.');
      await expect(toast(screen, error)).toBeVisible();
      await expect(button).toHaveAttribute('aria-pressed', String(!saving));
      await browser.unroute(path);

      const held = Promise.withResolvers<void>();
      const requests: unknown[] = [];
      await browser.route(path, async (route) => {
        if (route.request.method !== method) return route.fallback();
        requests.push(saving ? JSON.parse(route.request.postData ?? 'null') : new URL(route.request.url).pathname);
        await held.promise;
        await route.fallback();
      });
      try {
        await browser.evaluate(() => {
          const heart = document.querySelector('main button[aria-pressed]')!;
          for (let i = 0; i < 2; i++) heart.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await expect(button).toBeDisabled();
        await expect(button).toHaveAttribute('aria-busy', 'true');
        await checkPurchaseRow(browser, label, english);
      } finally {
        held.resolve();
      }
      const success = english ? (saving ? 'Added to wishlist.' : 'Removed from wishlist.')
        : (saving ? 'أُضيف المنتج إلى المفضلة.' : 'أُزيل المنتج من المفضلة.');
      await expect(toast(screen, success)).toBeVisible();
      expect(requests).toEqual([saving ? { product_id: productId } : `/api/customers/wish-lists/${rowId}`]);
      await browser.unroute(path);
      const [list] = await Promise.all([browser.waitForResponse(WISHLIST), browser.reload()]);
      const row = (await list.json()).data.wish_lists.find((item: { products_id: number }) => item.products_id === productId);
      if (saving) rowId = row.id;
      else expect(row).toBeUndefined();
      await expect(heading).toBeVisible();
      const heart = browser.locator('main button[aria-pressed]').first();
      await expect(heart).toBeEnabled();
      await expect(heart).toHaveAttribute('aria-pressed', String(saving));
    }
  });
}

async function accountAction(screen: Screen, label: string) {
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('button', label).tap();
}

test('a customer removes a product from the wishlist, and it stays removed after a reload', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');

  await app.open('/');
  await accountAction(screen, 'تسجيل الدخول');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', MIRROR.page).tap();
  await main.getByRole('list', 'المنتجات').getByRole('link', MIRROR.name).tap();
  await expect(main.getByRole('heading', MIRROR.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للمفضلة').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'أُضيف المنتج إلى المفضلة.' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'في المفضلة')).toHaveAttribute('aria-pressed', 'true');

  await accountAction(screen, 'المفضلة');
  await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible();
  const remove = main.getByRole('button', `إزالة ${MIRROR.name} من المفضلة`);
  await expect(remove).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', `عرض ${MIRROR.name}`)).toBeVisible();

  // A failed removal keeps the product and says so.
  await browser.route(WISHLIST_ROW, (route) => (
    route.request.method === 'DELETE' ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()
  ));
  await remove.tap();
  await expect(toast(screen, 'تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.')).toBeVisible({ timeout: 10_000 });
  await expect(remove).toBeVisible();
  await browser.unroute(WISHLIST_ROW);

  const [removed] = await Promise.all([
    browser.waitForResponse(WISHLIST_ROW),
    remove.tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(remove).toHaveCount(0);
  await expect(toast(screen, 'أُزيل المنتج من المفضلة.')).toBeVisible();
  await expect(main.getByRole('alert')).toHaveCount(0);

  await browser.reload();
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible({ timeout: 10_000 });
  await expect(remove).toHaveCount(0);
});

test('the heart on a product card saves the product to the wishlist, and asks a visitor to sign in', async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');
  // The card shows its heart on hover or focus; focus reaches it the same way a keyboard does.
  const tapVaseHeart = async () => {
    await header.getByRole('searchbox', 'البحث').fill('Ceramic Vase');
    await header.getByRole('searchbox', 'البحث').press('Enter');
    const heart = emptyHeart(main, 'Ceramic Vase');
    // A signed-in heart waits for the wishlist, and a disabled button cannot take focus.
    await expect(heart).toBeEnabled({ timeout: 10_000 });
    await heart.focus();
    await heart.tap();
  };

  await app.open('/');
  await tapVaseHeart();
  const signInFirst = screen.getByRole('alert').filter({ hasText: 'سجّل الدخول لتحفظ المنتجات في المفضلة.' });
  await expect(signInFirst).toBeVisible();
  // The product page button asks the same, instead of showing the server's «Unauthenticated.».
  await main.getByRole('link', 'Ceramic Vase').tap();
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(signInFirst).toHaveCount(0, { timeout: 10_000 });
  await main.getByRole('button', 'أضف للمفضلة').tap();
  await expect(signInFirst).toBeVisible();
  await expect(main.getByText('Unauthenticated', { exact: false })).toHaveCount(0);

  await accountAction(screen, 'تسجيل الدخول');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await tapVaseHeart();
  await expect(screen.getByRole('alert').filter({ hasText: 'أُضيف المنتج إلى المفضلة.' })).toBeVisible({ timeout: 10_000 });

  // The saved product is on the wishlist page; removing it leaves Rama's list as it was.
  await accountAction(screen, 'المفضلة');
  const remove = main.getByRole('button', 'إزالة Ceramic Vase من المفضلة');
  await expect(remove).toBeVisible({ timeout: 10_000 });
  await remove.tap();
  await expect(remove).toHaveCount(0);
});

// The home page features the four best-rated products, Copper Tray and Damascus
// Lantern among them. Rama keeps Copper Tray in her wishlist; this test saves the
// Lantern and removes it again from its card.
test('the card hearts show what the wishlist holds, after a reload, in search and on the wishlist page, and a full heart removes the product', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const nav = header.getByRole('navigation', 'التنقل الرئيسي');
  const LANTERN = 'Damascus Lantern';
  let listLoads = 0;
  await browser.route('**/api/customers/wish-lists', (route) => {
    if (route.request.method === 'GET') listLoads += 1;
    return route.fallback();
  });

  await app.open('/');
  await expect(fullHeart(main, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  // The heart shows on hover or focus; focus reaches it the same way a keyboard does.
  await emptyHeart(main, LANTERN).focus();
  await emptyHeart(main, LANTERN).tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'أُضيف المنتج إلى المفضلة.' })).toBeVisible({ timeout: 10_000 });
  await expect(fullHeart(main, LANTERN)).toBeVisible();

  listLoads = 0;
  await browser.reload();
  await expect(fullHeart(main, LANTERN)).toBeVisible({ timeout: 10_000 });
  await header.getByRole('searchbox', 'البحث').fill(LANTERN);
  await header.getByRole('searchbox', 'البحث').press('Enter');
  await expect(browser).toHaveURL(/\/search\?/);
  await expect(fullHeart(main, LANTERN)).toBeVisible({ timeout: 10_000 });
  // Every list reads the one wishlist load.
  expect(listLoads).toBe(1);

  await accountAction(screen, 'المفضلة');
  await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible();
  await expect(fullHeart(main, LANTERN)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', `عرض ${LANTERN}`)).toHaveAttribute('href', /^\/products\/[1-9]\d*$/);

  await nav.getByRole('button', 'الرئيسية').tap();
  await expect(browser).toHaveURL('/');
  await fullHeart(main, LANTERN).focus();
  const [removed] = await Promise.all([
    browser.waitForResponse('**/api/customers/wish-lists/*'),
    fullHeart(main, LANTERN).tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(screen.getByRole('alert').filter({ hasText: 'أُزيل المنتج من المفضلة.' })).toBeVisible({ timeout: 10_000 });
  await expect(emptyHeart(main, LANTERN)).toBeVisible();

  await browser.reload();
  await expect(fullHeart(main, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(emptyHeart(main, LANTERN)).toBeVisible();
  await accountAction(screen, 'المفضلة');
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'إزالة Damascus Lantern من المفضلة')).toHaveCount(0);
});

test('on a phone the card heart shows and takes a tap without hover or focus', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  const heart = emptyHeart(screen.getByRole('main'), 'Damascus Lantern');
  await expect(heart).toBeAttached({ timeout: 10_000 });
  // Playwright counts an element at opacity 0 as visible, so read what the eye and the finger get.
  await expect.poll(() => browser.evaluate(() => {
    const button = document.querySelector('main article button[aria-label*="Damascus Lantern"]');
    const actions = button ? getComputedStyle(button.parentElement as Element) : null;
    return actions && { opacity: actions.opacity, pointerEvents: actions.pointerEvents };
  })).toEqual({ opacity: '1', pointerEvents: 'auto' });
  await heart.tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'سجّل الدخول لتحفظ المنتجات في المفضلة.' })).toBeVisible();
});

test('the wishlist page names the featured product\'s category, strikes an old price only when it is higher, and prices a product without a new price at its old one', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tray = main.getByRole('listitem').filter({ hasText: 'Copper Tray' });
  // First Copper Tray's old price, as the server sends it, made equal to its price: no longer a discount.
  let change: (product: Record<string, unknown>) => void = (product) => { product.old_price = product.new_price; };
  let newPrice = '';
  let oldPrice = '';
  await browser.route('**/api/customers/wish-lists', async (route) => {
    if (route.request.method !== 'GET') return route.fallback();
    const upstream = await route.fetch();
    const body = await upstream.json();
    for (const row of body.data.wish_lists) {
      if (row.product.name === 'Copper Tray') {
        newPrice = `$${Number(row.product.new_price)}`;
        oldPrice = `$${Number(row.product.old_price)}`;
        change(row.product);
      }
    }
    return route.fulfill({ status: upstream.status, json: body });
  });

  await app.open('/');
  await accountAction(screen, 'المفضلة');
  await expect(tray).toBeVisible({ timeout: 10_000 });
  await expect(tray.getByText('هدايا تقليدية')).toBeVisible();
  await expect(tray.getByText(newPrice)).toHaveCount(1);

  // Then no new price: the card shows the old price, not struck through, as the cart charges it.
  change = (product) => { product.new_price = null; };
  await browser.reload();
  await expect(tray).toBeVisible({ timeout: 10_000 });
  await expect(tray.getByText(oldPrice, { exact: true })).toHaveCount(1);
  expect(await browser.evaluate((shown: string) => [...document.querySelectorAll('main bdi')]
    .filter((span) => span.textContent === shown)
    .map((price) => price.closest('s') ? 'line-through' : getComputedStyle(price).textDecorationLine), oldPrice)).toEqual(['none']);
  await expect(tray.getByText('$0', { exact: true })).toHaveCount(0);
});

test('on the wishlist page a full card heart removes the product at once, and the product page button saves and removes it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const tray = main.getByRole('link', 'Copper Tray');

  await app.open('/');
  await accountAction(screen, 'المفضلة');
  await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible();
  const trayHeart = main.getByRole('button', 'إزالة Copper Tray من المفضلة');
  await expect(trayHeart).toBeVisible({ timeout: 10_000 });
  await trayHeart.focus();
  const [removed] = await Promise.all([
    browser.waitForResponse('**/api/customers/wish-lists/*'),
    trayHeart.tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(tray).toHaveCount(0);
  await expect(main.getByRole('heading', 'لا منتجات في المفضلة بعد')).toBeVisible();
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toHaveCount(0);

  // The product page button reads the same wishlist and toggles it both ways.
  await header.getByRole('searchbox', 'البحث').fill('Copper Tray');
  await header.getByRole('searchbox', 'البحث').press('Enter');
  await expect(emptyHeart(main, 'Copper Tray')).toBeEnabled({ timeout: 10_000 });
  await tray.tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const save = main.getByRole('button', 'أضف للمفضلة');
  const saved = main.getByRole('button', 'في المفضلة');
  await expect(save).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
  await save.tap();
  await expect(saved).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await saved.tap();
  await expect(save).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
  await save.tap();
  await expect(saved).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });

  // Rama's list is as it started, on the server too.
  await browser.reload();
  await expect(saved).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
});

// The wishlist page loads the list for itself. When a removal finishes while that
// load is on its way, the load's answer still lists the product; the product stays removed.
test('a product removed while the wishlist page loads stays removed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const LANTERN = 'Damascus Lantern';
  let hold = false;
  let releaseRemoval = () => {};
  const removalReleased = new Promise<void>((resolve) => { releaseRemoval = resolve; });
  let releasePageList = () => {};
  const pageListReleased = new Promise<void>((resolve) => { releasePageList = resolve; });
  // The page's own reads, not the hearts' background one; StrictMode may send two.
  let pageRequests = 0;
  let pageReads = 0;

  await browser.route(WISHLIST_ROW, async (route) => {
    if (route.request.method === 'DELETE' && hold) await removalReleased;
    return route.fallback();
  });
  await browser.route('**/api/customers/wish-lists', async (route) => {
    const passive = Object.entries(route.request.headers)
      .some(([name, value]) => name.toLowerCase() === 'x-portal-activity' && value === 'passive');
    if (route.request.method !== 'GET' || passive || !hold) return route.fallback();
    pageRequests += 1;
    // Read before the removal reaches the server: the list still holds the Lantern.
    const body = await (await route.fetch()).json();
    pageReads += 1;
    await pageListReleased;
    try {
      await route.fulfill({ status: 200, json: body });
    } catch {
      // StrictMode aborts its first request.
    }
  });

  try {
    await app.open('/');
    // The list has loaded once the saved product's heart is full.
    await expect(fullHeart(main, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
    await emptyHeart(main, LANTERN).focus();
    await emptyHeart(main, LANTERN).tap();
    await expect(fullHeart(main, LANTERN)).toBeEnabled({ timeout: 10_000 });

    hold = true;
    await fullHeart(main, LANTERN).tap();
    await accountAction(screen, 'المفضلة');
    await expect.poll(() => pageRequests > 0 && pageReads === pageRequests, { timeout: 10_000 }).toBe(true);
    releaseRemoval();
    await expect(screen.getByRole('alert').filter({ hasText: 'أُزيل المنتج من المفضلة.' })).toBeVisible({ timeout: 10_000 });
    releasePageList();

    await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(LANTERN)).toHaveCount(0);
  } finally {
    releaseRemoval();
    releasePageList();
  }

  // The server removed it too, so Rama's list is as seeded.
  hold = false;
  await browser.reload();
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(LANTERN)).toHaveCount(0);
});

// The hearts belong to the customer signed in now. In the same tab, after one
// customer signs out and another signs in, the first one's saved products show empty.
test('the next customer to sign in sees only their own saved products', async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const LANTERN = 'Damascus Lantern';
  const signIn = async (account: 'customer' | 'stockCheckout') => {
    const customer = credentials.user(account);
    await accountAction(screen, 'تسجيل الدخول');
    await main.getByLabel('البريد الإلكتروني').fill(customer.username);
    await main.getByLabel('كلمة المرور').fill(customer.password);
    await main.getByRole('button', 'تسجيل الدخول').tap();
    await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
    await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'الرئيسية').tap();
  };
  const signOut = async () => {
    await accountAction(screen, 'تسجيل الخروج');
    await expect(header.getByRole('button', /الدخول.*قائمة الحساب/)).toBeVisible({ timeout: 10_000 });
  };
  const tapLantern = async (from: typeof emptyHeart, to: typeof emptyHeart) => {
    await expect(from(main, LANTERN)).toBeEnabled({ timeout: 10_000 });
    await from(main, LANTERN).focus();
    await from(main, LANTERN).tap();
    await expect(to(main, LANTERN)).toBeEnabled({ timeout: 10_000 });
  };
  const checkProduct = async (saved: boolean) => {
    await main.getByRole('link', LANTERN).tap();
    const action = main.getByRole('button', saved ? 'في المفضلة' : 'أضف للمفضلة');
    await expect(action).toBeEnabled();
    await expect(action).toHaveAttribute('aria-pressed', String(saved));
    await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'الرئيسية').tap();
  };

  await app.open('/');
  await signIn('stockCheckout');
  await tapLantern(emptyHeart, fullHeart);
  await signOut();

  await signIn('customer');
  // Rama's own saved product shows as saved; the other customer's does not.
  await expect(fullHeart(main, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(emptyHeart(main, LANTERN)).toBeVisible();
  await checkProduct(false);
  await signOut();

  // The first customer's list holds the Lantern still, and goes back to empty.
  await signIn('stockCheckout');
  await expect(fullHeart(main, LANTERN)).toBeVisible({ timeout: 10_000 });
  await checkProduct(true);
  await tapLantern(fullHeart, emptyHeart);
});

test('a failed removal on the English wishlist page names its close button in English', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await browser.route(WISHLIST_ROW, (route) => route.request.method === 'DELETE'
    ? route.fulfill({ status: 500, json: { message: 'internal failure' } }) : route.fallback());
  await app.open('/wishlist');
  await screen.getByRole('main').getByRole('button', /^Remove .+ from your wishlist$/).first().tap();
  await expect(toast(screen, 'The product could not be removed').getByRole('button', 'Close')).toBeVisible();
});

// #243: a wishlist that fails to load says so in Arabic, never with the server's English.
test('a wishlist that fails to load shows Arabic copy, never the server text', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/wish-lists', (route) => route.fulfill({
    status: 500,
    json: { message: 'Unable to retrieve wish lists right now.' },
  }));

  await app.open('/wishlist');
  // Round 2: the load failure is a card with «إعادة المحاولة».
  const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المفضلة' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(card.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await expect(main).not.toContainText('Unable to retrieve');
});

test('the wishlist shows its error card when the list fails, and a retry brings the list back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(WISHLIST, (route) => route.fulfill({ status: 500, json: { message: 'internal failure' } }));
  await app.open('/wishlist');
  const failure = main.getByRole('alert');
  await expect(failure).toHaveCount(1);
  await expect(failure.getByRole('heading', 'تعذّر تحميل المفضلة')).toBeVisible();
  await expect(failure).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  // The whole message follows a change of language.
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(failure).toContainText('Something went wrong on the server. Try again shortly.');
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');
  await browser.unroute(WISHLIST);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(fullHeart(main, 'Copper Tray')).toBeVisible();
  await expect(failure).toHaveCount(0);
});

test('the loading wishlist keeps the height of the products that replace it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tileHeights = () => browser.evaluate(() => [...document.querySelectorAll('main ul:first-child > li')].map((tile) => tile.getBoundingClientRect().height));
  await browser.setViewport({ width: 390, height: 844 });
  const held = Promise.withResolvers<void>();
  await browser.route(WISHLIST, async (route) => {
    await held.promise;
    await route.fallback();
  });
  let loading: number[] = [];
  try {
    await app.open('/wishlist');
    await expect(main.getByRole('status', /^جارٍ تحميل المفضلة/)).toBeAttached();
    await browser.evaluate(() => document.fonts.ready.then(() => undefined));
    loading = await tileHeights();
  } finally {
    held.resolve();
  }
  await expect(fullHeart(main, 'Copper Tray')).toBeVisible();
  expect(Math.abs((await tileHeights())[0] - loading[0])).toBeLessThan(1);
});
