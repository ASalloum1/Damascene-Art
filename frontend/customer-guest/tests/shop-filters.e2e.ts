import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { accountButton } from './support/header.ts';
import { cardNames, CATALOG, chooseKind, kindButton, kindList, SCENE_PRODUCTS } from './support/shop.ts';

const [GALLERY, BOWL, BASKET, CANDLE, HANGING, VASE, LANTERN, TRAY, BOX, MIRROR] = CATALOG;
const [BACKGAMMON, CARVED_TRAY, CLUTCH, MOSAIC_BOX, SHELL_BOX] = SCENE_PRODUCTS;
const GIFTS = 'هدايا تقليدية';
const DECOR = 'ديكور يدوي';
const BY_PRICE = [CANDLE, VASE, BOX, HANGING, TRAY, LANTERN, BASKET, MIRROR, BOWL, GALLERY, CARVED_TRAY, CLUTCH, SHELL_BOX, MOSAIC_BOX, BACKGAMMON];

const entries = (browser: Browser) => browser.evaluate(() => window.history.length);
/** The controls behind «تصفية وترتيب», in Arabic. */
const tools = (screen: Screen) => {
  const main = screen.getByRole('main');
  return {
    toggle: main.getByRole('button', 'تصفية وترتيب'), clear: main.getByRole('button', 'مسح التصفية'),
    from: main.getByLabel(/^من/), to: main.getByLabel(/^إلى/),
    choice: (name: string) => main.getByRole('button', name, { exact: true }),
  };
};

test('a category link stays filtered while the category names load or fail', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const held = Promise.withResolvers<void>(), failed = Promise.withResolvers<void>();
  await browser.route('**/api/customers/categories', async (route) => {
    await held.promise;
    await route.abort();
    failed.resolve();
  });
  try {
    await app.open('/shop?category=999999');
    await expect(main.getByText('لا توجد منتجات بهذا الاختيار.')).toBeVisible({ timeout: 10_000 });
    // Its name is not known yet: the list says that something is chosen.
    await expect(kindButton(screen)).toHaveText('التصنيف: …');
  } finally {
    held.resolve();
  }
  await failed.promise;
  await expect(kindButton(screen)).toHaveText('التصنيف: …');
  await expect(cardNames(browser)).toHaveCount(0);
  await main.getByRole('button', 'اعرض كل المنتجات').tap();
  await expect(cardNames(browser)).toHaveCount(15);
});

test('an unavailable category is named in the title and in the list, and can be cleared', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop?category=999999');
  await expect(main.getByRole('heading', 'تصنيف غير متاح', { level: 1 })).toBeVisible();
  await expect(kindButton(screen)).toHaveText('التصنيف: تصنيف غير متاح');
  await expect(main.getByText('لا توجد منتجات بهذا الاختيار.')).toBeVisible();
  await main.getByRole('button', 'اعرض كل المنتجات').tap();
  await expect(browser).toHaveURL('/shop');
  await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
  await expect(cardNames(browser)).toHaveCount(15);
});

for (const session of [undefined, 'customer'] as const) {
  const who = session ?? 'guest';

  test(`${who} intersects shared price, category and published rating limits`, { session }, async ({ app, browser, screen }) => {
    const names = cardNames(browser), { from, to, choice, toggle } = tools(screen);
    // E2ECustomerReviewSeeder publishes 4 stars for the candle and box, 3 for
    // the bowl. The vase and gallery have no public reviews despite stored scores.
    await app.open('/shop?min_price=29&max_price=42&min_rating=4&sort=price-asc&store=2&store_id=1&variant=C&in_stock=1');
    if (session) await expect(accountButton(screen, 'Rama')).toBeVisible();
    await expect(browser).toHaveURL('/shop?min_price=29&max_price=42&min_rating=4&sort=price-asc');
    await expect(names).toHaveText([CANDLE, BOX]);
    // A link with filters opens with its filters on show.
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(choice('4 فأكثر')).toHaveAttribute('aria-pressed', 'true');
    const history = await entries(browser);
    await from.fill('29.01');
    await expect(names).toHaveText([BOX]);
    await from.clear();
    await to.fill('29');
    await expect(names).toHaveText([CANDLE]);
    await to.clear();
    await from.fill('95');
    await expect(names).toHaveText([MIRROR]);
    await choice('3 فأكثر').tap();
    await expect(names).toHaveText([MIRROR, BOWL]);
    await from.fill('65');
    await to.fill('125');
    await chooseKind(screen, DECOR);
    await expect(names).toHaveText([MIRROR]);
    await expect(browser).toHaveURL(/\/shop\?(?=.*category=[1-9]\d*)(?=.*min_price=65)(?=.*max_price=125)(?=.*min_rating=3)(?=.*sort=price-asc)/);
    const shared = new URL(await browser.url());
    expect(await entries(browser)).toBe(history);
    await browser.reload();
    await expect(names).toHaveText([MIRROR]);
    await app.open('/shop');
    await expect(names).toHaveCount(15);
    await app.open(shared.pathname + shared.search);
    await expect(names).toHaveText([MIRROR]);
    await expect(kindButton(screen)).toHaveText(`التصنيف: ${DECOR}`);
    await expect(choice('3 فأكثر')).toHaveAttribute('aria-pressed', 'true');
    await expect(from).toHaveValue('65');
    await expect(to).toHaveValue('125');
    await choice('كل التقييمات').tap();
    await expect(names).toHaveText([MIRROR, GALLERY]);
    await chooseKind(screen, 'الكل');
    await expect(browser).toHaveURL(/\/shop\?(?!.*(?:category|min_rating)=)(?=.*min_price=65)(?=.*max_price=125)(?=.*sort=price-asc)/);
    await expect(names).toHaveText([TRAY, LANTERN, BASKET, MIRROR, BOWL, GALLERY]);
  });

  test(`${who} orders all products and clears every filter while keeping the order`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main'), names = cardNames(browser), { from, to, choice, toggle, clear } = tools(screen);
    await app.open('/shop?page=2&store=8&store_id=15&variant=A&in_stock=0');
    await expect(browser).toHaveURL('/shop');
    await expect(names).toHaveText([...CATALOG, ...SCENE_PRODUCTS]);
    await toggle.tap();
    await expect(choice('الأحدث')).toHaveAttribute('aria-pressed', 'true');
    // Nothing is chosen, so there is nothing to clear; the order alone is no filter.
    await expect(clear).toHaveCount(0);
    const history = await entries(browser);
    await choice('الأقل سعراً').tap();
    await expect(names).toHaveText(BY_PRICE);
    await choice('الأعلى سعراً').tap();
    await expect(browser).toHaveURL('/shop?sort=price-desc');
    await expect(clear).toHaveCount(0);
    // The two for 95 keep the order of their numbers.
    await expect(names).toHaveText([BACKGAMMON, MOSAIC_BOX, SHELL_BOX, CLUTCH, CARVED_TRAY, GALLERY, MIRROR, BOWL, BASKET, LANTERN, TRAY, HANGING, BOX, VASE, CANDLE]);
    await from.fill('200');
    await expect(browser).toHaveURL(/\/shop\?(?=.*min_price=200)(?=.*sort=price-desc)/);
    await expect(names).toHaveText([BACKGAMMON, MOSAIC_BOX]);
    await clear.tap();
    await expect(names).toHaveCount(15);
    await expect(browser).toHaveURL('/shop?sort=price-desc');
    // The button leaves with the last filter, and the focus goes to the button of the panel.
    await expect(clear).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(from).toHaveValue('');

    await choice('الأعلى تقييماً').tap();
    await expect(names.first()).toHaveText(MIRROR);
    await to.fill('42');
    // Equal published scores stand by their numbers, even when the cheaper one was added later.
    await expect(names).toHaveText([BOX, CANDLE, VASE]);
    await chooseKind(screen, GIFTS);
    await choice('3 فأكثر').tap();
    await expect(main.getByText('لا توجد منتجات بهذا الاختيار.')).toBeVisible();
    await to.fill('79');
    await expect(names).toHaveText([TRAY, LANTERN]);
    // The second price under the first one is said, and hides nothing.
    await from.fill('80');
    await expect(main.getByText('السعر الثاني أقل من الأول.')).toBeVisible();
    await from.fill('79');
    await expect(names).toHaveText([LANTERN]);
    await main.getByLabel('ابحث باسم المنتج').fill('zzqx');
    await expect(main.getByText('لا يوجد منتج باسم «zzqx» هنا.')).toBeVisible();
    await clear.tap();
    await expect(browser).toHaveURL('/shop?sort=rating');
    await expect(names).toHaveCount(15);
    for (const field of [from, to, main.getByLabel('ابحث باسم المنتج')]) await expect(field).toHaveValue('');
    await expect(choice('كل التقييمات')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('الأعلى تقييماً')).toHaveAttribute('aria-pressed', 'true');
    await expect(kindButton(screen)).toHaveText('التصنيف: الكل');
    expect(await entries(browser)).toBe(history);
  });
}

test('the filters and the list of categories work with the keyboard on a phone, in both languages', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  const main = screen.getByRole('main'), names = cardNames(browser);
  await app.open('/shop?sort=price-asc');
  for (const english of [false, true]) {
    if (english) {
      await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
      await app.open('/shop?sort=price-asc');
    }
    await expect(names).toHaveCount(15);
    const toggle = main.getByRole('button', english ? 'Filter and order' : 'تصفية وترتيب'), kinds = kindButton(screen);
    // A link with an order opens with the panel; the button closes and opens it.
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.press('Enter');
    await expect(main.getByRole('group', english ? 'Price' : 'السعر')).toHaveCount(0);
    await toggle.press('Enter');
    await expect(main.getByRole('group', english ? 'Price' : 'السعر')).toBeVisible();

    // The arrows walk through the categories, Escape closes the list and gives the focus back, Enter chooses.
    await kinds.press('ArrowDown');
    const line = (name: RegExp) => kindList(screen).getByRole('link', name);
    await expect(line(english ? /^All/ : /^الكل/)).toBeFocused();
    await browser.keyboard.press('End');
    await expect(line(english ? /^Checkout E2E Fixtures/ : /^منتجات اختبار الدفع/)).toBeFocused();
    await browser.keyboard.press('Escape');
    await expect(kinds).toHaveAttribute('aria-expanded', 'false');
    await expect(kinds).toBeFocused();
    await kinds.press('Enter');
    await line(english ? /^Seasonal Collection/ : /^مجموعة موسمية/).press('Enter');
    await expect(kinds).toHaveAttribute('aria-expanded', 'false');
    await expect(kinds).toBeFocused();
    await expect(names).toHaveText([CANDLE, BASKET]);
    await main.getByLabel(english ? /^To/ : /^إلى/).fill('29');
    await expect(names).toHaveText([CANDLE]);
    await expect(browser).toHaveURL(/\/shop\?(?=.*category=\d+)(?=.*max_price=29)(?=.*sort=price-asc)/);
    // The chosen line is marked, and in sight when the list opens again.
    await kinds.tap();
    await expect(line(english ? /^Seasonal Collection/ : /^مجموعة موسمية/)).toHaveAttribute('aria-current', 'true');
    await browser.keyboard.press('Escape');
    await main.getByRole('button', english ? 'Clear filters' : 'مسح التصفية').press('Enter');
    await expect(toggle).toBeFocused();
    await expect(browser).toHaveURL('/shop?sort=price-asc');
    await expect(names).toHaveCount(15);
  }
});

test('a late answer for words typed before cannot displace the newer products', async ({ app, browser, screen }) => {
  const names = cardNames(browser), field = screen.getByRole('main').getByLabel('ابحث باسم المنتج');
  const held = Promise.withResolvers<void>();
  let first = 0;
  await browser.route('**/api/customers/search*', async (route) => {
    if (route.request.url.includes('Copper')) { first += 1; await held.promise; }
    await route.continue();
  });
  try {
    await app.open('/shop');
    await expect(names).toHaveCount(15);
    await field.fill('Copper');
    await expect.poll(() => first).toBeGreaterThan(0);
    await field.fill('Ceramic');
    await expect(names).toHaveText([VASE]);
    const late = browser.waitForResponse(/search.*Copper/);
    held.resolve();
    await (await late).json();
  } finally {
    held.resolve();
  }
  await browser.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
  await expect(names).toHaveText([VASE]);
  await expect(field).toHaveValue('Ceramic');
});
