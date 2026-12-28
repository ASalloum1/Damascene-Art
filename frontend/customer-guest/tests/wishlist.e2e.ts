import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';
import { signInAs } from './support/account.ts';
import { customerRequest } from './support/customer-api.ts';
import { accountButton, fromAccount, goTo, guestButton, readIn } from './support/header.ts';
import { heart, productLink, searchFor } from './support/shop.ts';
import { toast, toasts, VISITOR_WISHLIST_TOAST } from './support/toast.ts';

// Rama (customer1@example.com, CustomerActivitySeeder.php) keeps the Copper Tray in her wishlist, which
// customer-session-lifecycle.e2e.ts reads. Each test here puts back what it changes, so her list ends as it started.
const WISHLIST = '**/api/customers/wish-lists';
const WISHLIST_ROW = '**/api/customers/wish-lists/*';
const LANTERN = 'Damascus Lantern';

// A heart keeps its name and says by `aria-pressed` whether the product is saved. On the wishlist page the words under a
// product take it out, and the words in its place bring it back.
const takeOut = (screen: Screen, name: string) => screen.getByRole('main').getByRole('button', `إزالة من المفضلة: ${name}`);
const bringBack = (screen: Screen, name: string) => screen.getByRole('main').getByRole('button', `إعادته إلى المفضلة: ${name}`);

const useEnglish = (browser: Browser) => browser.addInitScript(() => {
  if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
});
const saved = async (browser: Browser): Promise<string[]> => (await customerRequest(browser, '/api/customers/wish-lists')).body.data.wish_lists.map((row: { product: { name: string } }) => row.product.name);

test('a guest who presses a heart on an English product page is asked to sign in, and the product is saved after that', async ({ app, browser, screen }) => {
  await useEnglish(browser);
  const main = screen.getByRole('main');
  await app.open('/shop');
  await productLink(main, 'Wooden Box').tap();
  await expect(main.getByRole('heading', 'Wooden Box', { level: 1 })).toBeVisible();
  await expect(browser).toHaveURL(/\/products\/\d+$/);
  const page = new URL(await browser.url()).pathname;
  const box = main.getByRole('button', 'Add Wooden Box to your wishlist').first();
  await box.tap();
  await expect(toast(screen, 'Sign in to save products to your wishlist.').getByRole('button', 'Close')).toBeVisible();
  await expect(browser).toHaveURL('/login');

  const { username, password } = credentials.user('customer');
  await main.getByLabel('Email address').fill(username);
  await main.getByRole('textbox', 'Password').fill(password);
  await main.getByRole('button', 'Sign in').tap();
  await expect(browser).toHaveURL(page, { timeout: 10_000 });
  await expect(toast(screen, 'Added to wishlist.')).toBeVisible({ timeout: 10_000 });
  await expect(box).toHaveAttribute('aria-pressed', 'true');
  await box.tap();
  await expect(toast(screen, 'Removed from wishlist.')).toBeVisible();
  await expect.poll(() => saved(browser)).toEqual(['Copper Tray']);
});

test('a heart that is pressed before the wishlist is read only saves the product', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const held = Promise.withResolvers<void>();
  const written: string[] = [];
  await browser.route(WISHLIST_ROW, (route) => { written.push(route.request.method); return route.fallback(); });
  await browser.route(WISHLIST, async (route) => {
    if (route.request.method === 'GET') await held.promise;
    else written.push(route.request.method);
    await route.fallback();
  });
  try {
    await app.open('/shop');
    await productLink(main, 'Copper Tray').tap();
    // Nobody knows yet that this product is saved. The press must not take it out.
    await expect(accountButton(screen, 'Rama')).toBeVisible();
    await expect(heart(main, 'Copper Tray').first()).toHaveAttribute('aria-pressed', 'false');
    await heart(main, 'Copper Tray').first().tap();
    await expect(heart(main, 'Copper Tray').first()).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => written).toEqual(['POST']);
  } finally {
    held.resolve();
  }
  await expect(toast(screen, 'أُضيف المنتج إلى المفضلة.')).toBeVisible();
  await expect(heart(main, 'Copper Tray').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(heart(main, 'Copper Tray').first()).not.toHaveAttribute('aria-busy', 'true');
  expect(written).toEqual(['POST']);
  expect(await saved(browser)).toEqual(['Copper Tray']);
});

test('a session that ended shows the sign-in notice on the first wishlist change, and no failure', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop');
  await productLink(main, 'Wooden Box').tap();
  await expect(accountButton(screen, 'Rama')).toBeVisible();
  // The session is over for every question from now on, also for the one that asks who is signed in.
  for (const request of [WISHLIST, '**/api/customers/me']) await browser.route(request, (route) => route.fulfill({ status: 401, json: { message: 'Unauthenticated.' } }));
  await heart(main, 'Wooden Box').first().tap();
  await expect(toast(screen, VISITOR_WISHLIST_TOAST)).toBeVisible();
  await expect(browser).toHaveURL('/login');
  await expect(toast(screen, 'تعذّرت إضافة المنتج')).toHaveCount(0);
  await expect(toasts(screen).filter({ hasText: 'Unauthenticated' })).toHaveCount(0);
});

test('a product page whose wishlist does not load says so and offers a retry, and the product can still be bought', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(WISHLIST, (route) => route.fulfill({ status: 503, json: { message: 'internal failure' } }));
  await app.open('/shop');
  await productLink(main, 'Copper Tray').tap();
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المفضلة' });
  await expect(failure).toBeVisible();
  await expect(main).not.toContainText('internal failure');
  await expect(main.getByRole('button', 'أضف إلى السلة')).toBeEnabled();
  await browser.unroute(WISHLIST);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(heart(main, 'Copper Tray').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(failure).toHaveCount(0);
});

for (const language of ['ar', 'en'] as const) {
  test(`the heart of a product page on a phone in ${language} keeps the saved state across failures, quick presses and reloads`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const english = language === 'en';
    const main = screen.getByRole('main');
    await browser.setViewport({ width: 390, height: 844 });
    await browser.addInitScript((lang) => {
      if (location.origin === 'null') return;
      localStorage.setItem('damascene.auth.customer.language.v1', lang);
      localStorage.setItem('damascene.auth.customer.theme.v1', lang === 'ar' ? 'dark' : 'light');
    }, language);
    const name = english ? 'Ceramic Vase' : 'Wooden Box';
    await app.open('/shop');
    await productLink(main, name).tap();
    await expect(main.getByRole('heading', name, { level: 1 })).toBeVisible();
    await expect(browser).toHaveURL(/\/products\/\d+$/);
    const product = Number(new URL(await browser.url()).pathname.split('/').pop());
    const button = main.getByRole('button', english ? `Add ${name} to your wishlist` : `إضافة ${name} إلى المفضلة`).first();
    let row: number | undefined;
    for (const saving of [true, false]) {
      const path = saving ? WISHLIST : WISHLIST_ROW, method = saving ? 'POST' : 'DELETE';
      await expect(button).toHaveAttribute('aria-pressed', String(!saving));
      await browser.route(path, (route) => route.request.method === method
        ? route.fulfill({ status: 500, json: { message: 'internal failure' } }) : route.fallback());
      await button.tap();
      const refused = english
        ? (saving ? 'Could not add the product to your wishlist. Try again.' : 'Could not remove the product from your wishlist. Try again.')
        : (saving ? 'تعذّرت إضافة المنتج إلى المفضلة، أعد المحاولة.' : 'تعذّرت إزالة المنتج من المفضلة، أعد المحاولة.');
      await expect(toast(screen, refused)).toBeVisible();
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
          const one = document.querySelector('main .buy-heart')!;
          for (let i = 0; i < 2; i++) one.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        // The heart shows the new state at once, and that it is not settled yet.
        await expect(button).toHaveAttribute('aria-busy', 'true');
        await expect(button).toHaveAttribute('aria-pressed', String(saving));
      } finally {
        held.resolve();
      }
      const done = english ? (saving ? 'Added to wishlist.' : 'Removed from wishlist.') : (saving ? 'أُضيف المنتج إلى المفضلة.' : 'أُزيل المنتج من المفضلة.');
      await expect(toast(screen, done)).toBeVisible();
      expect(requests).toEqual([saving ? { product_id: product } : `/api/customers/wish-lists/${row}`]);
      await browser.unroute(path);
      await browser.reload();
      const kept = (await customerRequest(browser, '/api/customers/wish-lists')).body.data.wish_lists.find((item: { products_id: number }) => item.products_id === product);
      if (saving) row = kept.id;
      else expect(kept).toBeUndefined();
      await expect(button).toHaveAttribute('aria-pressed', String(saving), { timeout: 10_000 });
    }
  });
}

test('a product that is taken out of the wishlist leaves its place, comes back there, and is gone after a reload', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const places = browser.locator('main .sv > ul > li');
  await app.open('/search?q=Mosaic%20Mirror');
  await heart(main, 'Mosaic Mirror').tap();
  await expect(toast(screen, 'أُضيف المنتج إلى المفضلة.')).toBeVisible({ timeout: 10_000 });
  await fromAccount(screen, 'المفضلة');
  await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible();
  // The newest first.
  await expect(places).toHaveCount(2);
  await expect(places.first()).toContainText('Mosaic Mirror');
  await expect(main.getByText(/^منتجان محفوظان/)).toBeVisible();

  // A removal that fails keeps the product and says so.
  await browser.route(WISHLIST_ROW, (route) => (route.request.method === 'DELETE' ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()));
  await takeOut(screen, 'Mosaic Mirror').tap();
  await expect(toast(screen, 'تعذّرت إزالة المنتج من المفضلة، أعد المحاولة.')).toBeVisible();
  await expect(takeOut(screen, 'Mosaic Mirror')).toBeVisible();
  await expect(productLink(main, 'Mosaic Mirror')).toHaveAttribute('href', /^\/products\/\d+$/);
  await browser.unroute(WISHLIST_ROW);

  // Taken out: the place stays, first as before, and has no link to a product any more.
  await takeOut(screen, 'Mosaic Mirror').tap();
  await expect(toast(screen, 'أُزيل المنتج من المفضلة.')).toBeVisible();
  await expect(places.first()).toContainText('أزلته من المفضلة');
  await expect(places.first().getByRole('link')).toHaveCount(0);
  await expect(main.getByText(/^منتج واحد محفوظ/)).toBeVisible();
  expect(await saved(browser)).toEqual(['Copper Tray']);
  // The control of the place is the same one, so the focus is still on it and it brings the product back.
  await expect(bringBack(screen, 'Mosaic Mirror')).toBeFocused();
  await bringBack(screen, 'Mosaic Mirror').tap();
  await expect(productLink(places.first(), 'Mosaic Mirror')).toBeVisible();
  await expect.poll(() => saved(browser)).toEqual(['Mosaic Mirror', 'Copper Tray']);

  await expect(takeOut(screen, 'Mosaic Mirror')).not.toHaveAttribute('aria-busy', 'true');
  await takeOut(screen, 'Mosaic Mirror').tap();
  await expect.poll(() => saved(browser)).toEqual(['Copper Tray']);
  await browser.reload();
  await expect(takeOut(screen, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(places).toHaveCount(1);
});

test('the heart on a product card asks a visitor to sign in, comes back to the same search and saves the product', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await searchFor(screen, 'Ceramic Vase');
  await heart(main, 'Ceramic Vase').tap();
  await expect(toast(screen, VISITOR_WISHLIST_TOAST)).toBeVisible();
  await expect(browser).toHaveURL('/login');
  await expect(screen.getByText('Unauthenticated', { exact: false })).toHaveCount(0);

  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/search?q=Ceramic+Vase', { timeout: 10_000 });
  await expect(toast(screen, 'أُضيف المنتج إلى المفضلة.')).toBeVisible({ timeout: 10_000 });
  await expect(heart(main, 'Ceramic Vase')).toHaveAttribute('aria-pressed', 'true');
  await fromAccount(screen, 'المفضلة');
  await takeOut(screen, 'Ceramic Vase').tap();
  await expect.poll(() => saved(browser)).toEqual(['Copper Tray']);
});

test('the hearts show what the wishlist holds on every page after one question to the server, and a second press takes the product out', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let reads = 0;
  await browser.route(WISHLIST, (route) => {
    if (route.request.method === 'GET') reads += 1;
    return route.fallback();
  });
  await app.open('/shop');
  await expect(heart(main, 'Copper Tray')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'false');
  await heart(main, LANTERN).tap();
  await expect(toast(screen, 'أُضيف المنتج إلى المفضلة.')).toBeVisible();
  await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'true');

  reads = 0;
  await browser.reload();
  await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await searchFor(screen, LANTERN);
  await expect(browser).toHaveURL(/\/search\?/);
  await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'true');
  await productLink(main, LANTERN).tap();
  await expect(main.getByRole('heading', LANTERN, { level: 1 })).toBeVisible();
  await expect(heart(main, LANTERN).first()).toHaveAttribute('aria-pressed', 'true');
  expect(reads).toBe(1);

  await fromAccount(screen, 'المفضلة');
  await expect(takeOut(screen, LANTERN)).toBeVisible();
  await expect(productLink(main, LANTERN)).toHaveAttribute('href', /^\/products\/[1-9]\d*$/);

  await browser.back();
  await heart(main, LANTERN).first().tap();
  await expect(toast(screen, 'أُزيل المنتج من المفضلة.')).toBeVisible();
  await expect(heart(main, LANTERN).first()).toHaveAttribute('aria-pressed', 'false');
  await browser.reload();
  await expect(accountButton(screen, 'Rama')).toBeVisible();
  await expect(heart(main, LANTERN).first()).toHaveAttribute('aria-pressed', 'false');
  expect(await saved(browser)).toEqual(['Copper Tray']);
});

test('on a phone the heart of a card on the home page shows without a hover and is as large as a finger', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  const first = screen.getByRole('main').getByRole('button', /^إضافة .+ إلى المفضلة$/).first();
  await expect(first).toBeAttached({ timeout: 10_000 });
  // An element at opacity 0 counts as visible, so read what the eye and the finger get.
  const look = await browser.evaluate(() => {
    const one = document.querySelector('main .card-item .heart') as HTMLElement;
    one.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = one.getBoundingClientRect(), style = getComputedStyle(one);
    return { opacity: style.opacity, width: box.width, height: box.height, top: one.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) };
  });
  expect(look.opacity).toBe('1');
  expect(Math.min(look.width, look.height)).toBeGreaterThanOrEqual(44);
  expect(look.top).toBe(true);
  await first.tap();
  await expect(toast(screen, VISITOR_WISHLIST_TOAST)).toBeVisible();
});

test('the wishlist page strikes an old price only when it is higher, and prices a product without a new price at its old one', { session: 'customer' }, async ({ app, browser, screen }) => {
  const tray = screen.getByRole('main').getByRole('listitem').filter({ hasText: 'Copper Tray' });
  let change: (product: Record<string, unknown>) => void = () => {};
  let price = '', before = '';
  await browser.route(WISHLIST, async (route) => {
    if (route.request.method !== 'GET') return route.fallback();
    const upstream = await route.fetch(), body = await upstream.json();
    for (const { product } of body.data.wish_lists) {
      price = `$${Number(product.new_price)}`;
      before = `$${Number(product.old_price)}`;
      change(product);
    }
    return route.fulfill({ status: upstream.status, json: body });
  });
  // As the server sends it: a lower price now.
  await app.open('/wishlist');
  await expect(tray).toBeVisible({ timeout: 10_000 });
  expect(before).not.toBe(price);
  await expect(tray.getByText(price)).toHaveCount(1);
  await expect(browser.locator('main .sv li s')).toHaveText(before);

  // The old price is the same: no discount.
  change = (product) => { product.old_price = product.new_price; };
  await browser.reload();
  await expect(tray.getByText(price)).toHaveCount(1, { timeout: 10_000 });
  await expect(browser.locator('main .sv li s')).toHaveCount(0);

  // No new price: the old one counts, as the cart charges it.
  change = (product) => { product.new_price = null; };
  await browser.reload();
  await expect(tray.getByText(before)).toHaveCount(1, { timeout: 10_000 });
  await expect(browser.locator('main .sv li s')).toHaveCount(0);
  await expect(tray).not.toContainText('$0');
});

// The wishlist page loads the list for itself. When a removal finishes while that load is on its way, the load's answer
// still lists the product; the product stays removed.
test('a product removed while the wishlist page loads stays removed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const removal = Promise.withResolvers<void>(), list = Promise.withResolvers<void>();
  let hold = false;
  // The page's own reads, not the hearts' background one.
  let asked = 0, read = 0;
  await browser.route(WISHLIST_ROW, async (route) => {
    if (route.request.method === 'DELETE' && hold) await removal.promise;
    return route.fallback();
  });
  await browser.route(WISHLIST, async (route) => {
    const passive = Object.entries(route.request.headers).some(([name, value]) => name.toLowerCase() === 'x-portal-activity' && value === 'passive');
    if (route.request.method !== 'GET' || passive || !hold) return route.fallback();
    asked += 1;
    // Read before the removal reaches the server: the list still holds the Lantern.
    const body = await (await route.fetch()).json();
    read += 1;
    await list.promise;
    await route.fulfill({ status: 200, json: body }).catch(() => {});
  });
  try {
    await app.open('/shop');
    await expect(heart(main, 'Copper Tray')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await heart(main, LANTERN).tap();
    await expect.poll(() => saved(browser)).toEqual([LANTERN, 'Copper Tray']);
    await expect(heart(main, LANTERN)).not.toHaveAttribute('aria-busy', 'true');

    hold = true;
    await heart(main, LANTERN).tap();
    await fromAccount(screen, 'المفضلة');
    await expect.poll(() => asked > 0 && read === asked, { timeout: 10_000 }).toBe(true);
    removal.resolve();
    await expect(toast(screen, 'أُزيل المنتج من المفضلة.')).toBeVisible({ timeout: 10_000 });
    list.resolve();
    await expect(takeOut(screen, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(LANTERN)).toHaveCount(0);
  } finally {
    removal.resolve();
    list.resolve();
  }
  // The server removed it too.
  hold = false;
  await browser.reload();
  await expect(takeOut(screen, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(LANTERN)).toHaveCount(0);
});

// The hearts belong to the customer who is signed in now. In the same tab, after one customer signs out and another signs
// in, the first one's saved products show empty.
test('the next customer to sign in sees only their own saved products', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const enter = async (account: 'customer' | 'stockCheckout') => {
    await fromAccount(screen, 'تسجيل الدخول');
    await expect(main.getByRole('heading', 'تسجيل الدخول', { level: 1 })).toBeVisible();
    await signInAs(screen, account);
    // Back on the page they came from.
    await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
    await expect(heart(main, LANTERN)).toBeVisible({ timeout: 10_000 });
  };
  const leave = async () => {
    await fromAccount(screen, 'تسجيل الخروج');
    await expect(guestButton(screen)).toBeVisible({ timeout: 10_000 });
    // Signing out leads home. In the same document, as without a reload.
    await goTo(screen, 'المتجر');
    await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'false');
  };

  await app.open('/shop');
  await enter('stockCheckout');
  await heart(main, LANTERN).tap();
  await expect(toast(screen, 'أُضيف المنتج إلى المفضلة.')).toBeVisible();
  await leave();

  await enter('customer');
  // Rama's own saved product shows as saved; the other customer's does not.
  await expect(heart(main, 'Copper Tray')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'false');
  await leave();

  // The first customer's list holds the Lantern still, and goes back to empty.
  await enter('stockCheckout');
  await expect(heart(main, LANTERN)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await expect(heart(main, 'Copper Tray')).toHaveAttribute('aria-pressed', 'false');
  await heart(main, LANTERN).tap();
  await expect(toast(screen, 'أُزيل المنتج من المفضلة.')).toBeVisible();
});

test('a failed removal on the English wishlist page names its close button in English', { session: 'customer' }, async ({ app, browser, screen }) => {
  await useEnglish(browser);
  await browser.route(WISHLIST_ROW, (route) => route.request.method === 'DELETE'
    ? route.fulfill({ status: 500, json: { message: 'internal failure' } }) : route.fallback());
  await app.open('/wishlist');
  await screen.getByRole('main').getByRole('button', 'Remove from wishlist: Copper Tray').tap();
  await expect(toast(screen, 'Could not remove the product').getByRole('button', 'Close')).toBeVisible();
});

// #243: a wishlist that fails to load says so in the language of the page, never with the server's English.
test('a wishlist that fails to load says so in the language of the page, and a retry brings the list back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(WISHLIST, (route) => route.fulfill({ status: 500, json: { message: 'Unable to retrieve wish lists right now.' } }));
  await app.open('/wishlist');
  const failure = main.getByRole('alert');
  await expect(failure).toHaveCount(1);
  await expect(failure).toContainText('تعذّر تحميل المفضلة. حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(main).not.toContainText('Unable to retrieve');
  // The whole message follows a change of language.
  await readIn(screen, 'en');
  await expect(failure).toContainText('Could not load your wishlist. Something went wrong on the server. Try again shortly.');
  await readIn(screen, 'ar');
  await browser.unroute(WISHLIST);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(takeOut(screen, 'Copper Tray')).toBeVisible();
  await expect(failure).toHaveCount(0);
});
