import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const CANDLE = 'Ramadan Candle Set';
const LANTERN = 'Damascus Lantern';
const MIRROR = 'Mosaic Mirror';
const BOX = 'Wooden Box';
const BOWL = 'Limited Quantity Bowl';
const GIFTS = 'هدايا تقليدية';
const DECOR = 'ديكور يدوي';
const GALLERY = 'E2E Scene Gallery Product';
const ALL = 'كل التصنيفات';
const ALL_RATINGS = 'كل التقييمات';

test('cards round fractional ratings only for display', async ({ app, browser, screen }) => {
  // Supply fractional averages on two real search results without changing the shared review fixtures.
  await browser.route('**/api/customers/search', async (route) => {
    const body = await (await route.fetch()).json();
    for (const product of body.data.products) {
      if (product.name === CANDLE) product.average_rate = 10 / 3;
      if (product.name === BOX) product.average_rate = 3.96;
    }
    await route.fulfill({ json: body });
  });
  await app.open('/shop?max_price=42&min_rating=3');
  const main = screen.getByRole('main');
  const grid = main.getByRole('list', 'المنتجات');
  await expect(grid.getByRole('article').filter({ hasText: CANDLE }).getByRole('img', '3.3 من 5 نجوم')).toBeVisible();
  await expect(grid.getByRole('article').filter({ hasText: BOX }).getByRole('img', '4 من 5 نجوم')).toBeVisible();
  await main.getByRole('radio', '4 فأكثر').tap();
  await expect(main.getByRole('heading', 'لا توجد منتجات')).toBeVisible();
});

test('a category link stays visibly filtered while category names load or fail', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.addInitScript(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
  const held = Promise.withResolvers<void>();
  const failed = Promise.withResolvers<void>();
  await browser.route('**/api/customers/categories', async (route) => {
    await held.promise;
    await route.abort();
    failed.resolve();
  });
  const selected = main.getByRole('heading', 'Selected category');
  const picker = main.getByRole('button', 'Category Selected category');
  try {
    await app.open('/shop?category=999999');
    await expect(main.getByRole('heading', 'No products found')).toBeVisible();
    await expect(selected).toBeVisible();
    await expect(picker).toHaveAttribute('aria-expanded', 'true');
    await expect(main.getByText('No matching categories')).toHaveCount(0);
  } finally {
    held.resolve();
  }
  await failed.promise;
  await main.getByRole('searchbox', 'Find a category').fill('zzzz');
  await expect(main.getByText('No matching categories')).toBeVisible();
  await expect(selected).toBeVisible();
  await expect(picker).toBeVisible();
});

test('an unavailable category is named in both controls and can be cleared', async ({ app, browser, screen }) => {
  await app.open('/shop?category=999999');
  const main = screen.getByRole('main');
  await expect(main.getByRole('radio', GIFTS)).toBeVisible();
  await expect(main.getByRole('heading', 'تصنيف غير متاح')).toBeVisible();
  await expect(main.getByRole('button', 'التصنيف تصنيف غير متاح')).toBeVisible();
  await expect(main.getByRole('heading', 'لا توجد منتجات')).toBeVisible();
  await main.getByRole('button', 'مسح الفلاتر').tap();
  await expect(browser).toHaveURL('/shop');
  await expect(main.getByRole('heading', 'كل المنتجات')).toBeVisible();
  await expect(main.getByRole('list', 'المنتجات').getByRole('listitem')).toHaveCount(9);
});

for (const session of [undefined, 'customer'] as const) {
  const who = session ?? 'guest';

  test(`${who} intersects shared price, category and published rating limits`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const panel = main.getByRole('complementary', 'الفلاتر');
    const grid = main.getByRole('list', 'المنتجات');
    const names = grid.getByRole('heading');
    const min = panel.getByLabel('أدنى سعر');
    const max = panel.getByLabel('أعلى سعر');
    const rating = panel.getByRole('button', /^التقييم /);
    const category = panel.getByRole('button', /^التصنيف /);
    // E2ECustomerReviewSeeder publishes 4 stars for the candle and box, 3 for
    // the bowl. The vase and gallery have no public reviews despite stored scores.
    await app.open('/shop?min_price=29&max_price=42&min_rating=4&sort=price-asc&store=2&store_id=1&variant=C&in_stock=1');
    if (session) await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
    await expect(browser).toHaveURL('/shop?min_price=29&max_price=42&min_rating=4&sort=price-asc');
    await expect(names).toHaveText([CANDLE, BOX]);
    expect(await browser.evaluate(() => {
      const panel = document.querySelector('main aside')!;
      const buttons = panel.querySelectorAll('button');
      // The button to the sold-out section follows it (#375).
      const reset = [...buttons].find((button) => button.textContent!.trim() === 'مسح الفلاتر')!;
      const style = getComputedStyle(reset);
      return {
        fullWidth: reset.offsetWidth === buttons[0].offsetWidth,
        icon: Boolean(reset.querySelector('svg')),
        color: style.color,
        background: style.backgroundColor,
      };
    })).toEqual({ fullWidth: true, icon: true, color: 'rgb(255, 255, 255)', background: 'rgb(179, 38, 30)' });
    await expect(rating).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByRole('radio', '4 فأكثر')).toBeChecked();
    const history = await browser.evaluate(() => window.history.length);
    await min.fill('29.01');
    await expect(names).toHaveText([BOX]);
    await min.clear();
    await max.fill('29');
    await expect(names).toHaveText([CANDLE]);
    await max.clear();
    await min.fill('95');
    await expect(grid.getByRole('link', MIRROR)).toBeVisible();
    await expect(grid.getByRole('link', BOWL)).toHaveCount(0);
    await panel.getByRole('radio', '3 فأكثر').tap();
    await expect(grid.getByRole('link', BOWL)).toBeVisible();
    await min.fill('65');
    await max.fill('125');
    await category.tap();
    await panel.getByRole('radio', DECOR).tap();
    await expect(names).toHaveText([MIRROR]);
    await expect(browser).toHaveURL(/\/shop\?category=[1-9]\d*&min_price=65&max_price=125&min_rating=3&sort=price-asc$/);
    const shared = new URL(await browser.url());
    expect(await browser.evaluate(() => window.history.length)).toBe(history);
    await browser.reload();
    await expect(names).toHaveText([MIRROR]);
    await app.open('/shop');
    await expect(names).toHaveCount(9);
    await app.open(shared.pathname + shared.search);
    await expect(names).toHaveText([MIRROR]);
    await expect(panel.getByRole('radio', DECOR)).toBeChecked();
    await expect(panel.getByRole('radio', '3 فأكثر')).toBeChecked();
    await expect(min).toHaveValue('65');
    await expect(max).toHaveValue('125');
    await panel.getByRole('radio', ALL_RATINGS).tap();
    await expect(rating).toHaveAttribute('aria-expanded', 'false');
    await expect(names).toHaveText([MIRROR, GALLERY]);
    await panel.getByRole('radio', ALL).tap();
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await expect(browser).toHaveURL('/shop?min_price=65&max_price=125&sort=price-asc');
    await expect(names).toHaveText(['Copper Tray', LANTERN, 'Gift Basket', MIRROR, BOWL, GALLERY]);
  });

  test(`${who} searches only the category list and can choose the same option again`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const panel = main.getByRole('complementary', 'الفلاتر');
    const category = panel.getByRole('button', /^التصنيف /);
    const rating = panel.getByRole('button', /^التقييم /);
    const search = panel.getByRole('searchbox', 'ابحث عن تصنيف');
    const grid = main.getByRole('list', 'المنتجات');
    await app.open('/shop');
    await expect(grid.getByRole('heading')).toHaveCount(9);
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await expect(rating).toHaveAttribute('aria-expanded', 'false');
    await rating.press('Enter');
    await panel.getByRole('radio', ALL_RATINGS).press('Space');
    await expect(rating).toBeFocused();
    await expect(rating).toHaveAttribute('aria-expanded', 'false');
    await category.press('Enter');
    await expect(panel.getByRole('radio')).toHaveCount(6);
    expect(await browser.evaluate(() => Array.from(document.querySelectorAll('main aside input[type=radio]'),
      (radio) => radio.closest('label')!.textContent.trim()))).toEqual([
      ALL, 'مجموعة موسمية', GIFTS, 'إكسسوارات منزلية', 'ديكور يدوي', 'منتجات اختبار الدفع',
    ]);
    await search.fill('zzzz');
    await expect(panel.getByText('لا توجد تصنيفات مطابقة')).toBeVisible();
    await expect(panel.getByRole('radio')).toHaveCount(1);
    await panel.getByRole('radio', ALL).tap();
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await expect(category).toBeFocused();
    await category.press('Space');
    await expect(search).toHaveValue('');
    await search.fill('الدفع');
    await expect(panel.getByRole('radio')).toHaveCount(2);
    await expect(grid.getByRole('heading')).toHaveCount(9);
    await expect(browser).toHaveURL('/shop');
    const checkout = panel.getByRole('radio', 'منتجات اختبار الدفع');
    await checkout.tap();
    await expect(grid.getByRole('heading')).toHaveText([BOWL]);
    await expect(search).toHaveValue('');
    await expect(checkout).toBeChecked();
    await category.tap();
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await category.tap();
    expect(await browser.evaluate(() => {
      const row = document.querySelector('main aside input:checked')!.closest('label')!;
      const list = row.parentElement!.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      return bounds.top >= list.top && bounds.bottom <= list.bottom;
    })).toBe(true);
    await search.fill('الدفع');
    await checkout.tap();
    await expect(search).toHaveValue('');
    await expect(grid.getByRole('heading')).toHaveText([BOWL]);
  });

  test(`${who} sorts across pages and clears every constraint while keeping the sort`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const panel = main.getByRole('complementary', 'الفلاتر');
    const clear = panel.getByRole('button', 'مسح الفلاتر');
    const sort = main.getByLabel('ترتيب حسب');
    const next = main.getByRole('button', 'الصفحة التالية');
    const names = main.getByRole('list', 'المنتجات').getByRole('heading');
    const search = panel.getByLabel('ابحث عن تصنيف');
    await app.open('/shop?page=2&store=8&store_id=15&variant=A&in_stock=0');
    await expect(browser).toHaveURL('/shop?page=2');
    await expect(sort).toHaveValue('newest');
    await expect(names).toHaveText([MIRROR]);
    const history = await browser.evaluate(() => window.history.length);
    await sort.selectOption({ value: 'price-desc' });
    await expect(browser).toHaveURL('/shop?sort=price-desc');
    await expect(clear).toBeDisabled();
    await expect(names).toHaveText([GALLERY, MIRROR, BOWL, 'Gift Basket', LANTERN,
      'Copper Tray', 'Wall Hanging', BOX, 'Ceramic Vase']);
    await next.tap();
    await expect(names).toHaveText([CANDLE]);
    await panel.getByLabel('أدنى سعر').fill('20');
    await expect(browser).toHaveURL('/shop?min_price=20&sort=price-desc');
    await expect(names).toHaveCount(9);
    await next.tap();
    await expect(browser).toHaveURL('/shop?min_price=20&sort=price-desc&page=2');
    await expect(names).toHaveText([CANDLE]);
    await clear.tap();
    await expect(names).toHaveCount(9);
    await expect(browser).toHaveURL('/shop?sort=price-desc');
    await expect(clear).toBeDisabled();
    await sort.selectOption({ value: 'rating' });
    await expect(names.first()).toHaveText(MIRROR);
    await panel.getByLabel('أعلى سعر').fill('42');
    // Equal published scores sort by ascending ID, even when the cheaper item was added later.
    await expect(names).toHaveText([BOX, CANDLE, 'Ceramic Vase']);
    await panel.getByRole('button', /^التصنيف /).tap();
    await panel.getByRole('radio', GIFTS).tap();
    await panel.getByRole('button', /^التقييم /).tap();
    await panel.getByRole('radio', '3 فأكثر').tap();
    await search.fill('موسمية');
    await expect(main.getByRole('heading', 'لا توجد منتجات')).toBeVisible();
    await panel.getByLabel('أعلى سعر').fill('79');
    await expect(names).toHaveText(['Copper Tray', LANTERN]);
    await panel.getByLabel('أدنى سعر').fill('80');
    await expect(main.getByRole('heading', 'لا توجد منتجات')).toBeVisible();
    await clear.tap();
    await expect(browser).toHaveURL('/shop?sort=rating');
    await expect(names).toHaveCount(9);
    await expect(clear).toBeDisabled();
    await expect(panel.getByLabel('أدنى سعر')).toHaveValue('');
    await expect(panel.getByLabel('أعلى سعر')).toHaveValue('');
    await expect(panel.getByRole('button', 'التقييم كل التقييمات')).toHaveAttribute('aria-expanded', 'false');
    const category = panel.getByRole('button', 'التصنيف كل التصنيفات');
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await category.tap();
    await expect(search).toHaveValue('');
    expect(await browser.evaluate(() => window.history.length)).toBe(history);
  });

  test(`${who} uses the phone sheet in both directions and returns focus with Escape`, { session }, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 390, height: 844 });
    const main = screen.getByRole('main');
    await app.open('/shop?sort=price-asc');
    for (const english of [false, true]) {
      if (english) {
        await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
        await browser.reload();
      }
      const filters = english ? 'Filters' : 'الفلاتر';
      const open = main.getByRole('button', filters);
      const sheet = main.getByRole('dialog', filters);
      const clear = sheet.getByRole('button', english ? 'Clear filters' : 'مسح الفلاتر');
      const view = sheet.getByRole('button', english ? 'View results' : 'عرض النتائج');
      const category = sheet.getByRole('button', /^(Category|التصنيف) /);
      const seasonal = sheet.getByRole('radio', english ? 'Seasonal Collection' : 'مجموعة موسمية');
      const max = sheet.getByLabel(english ? 'Maximum price' : 'أعلى سعر');
      const search = sheet.getByRole('searchbox');
      const names = main.getByRole('list', english ? 'Products' : 'المنتجات').getByRole('heading');
      const activeDot = () => browser.evaluate(() => Array.from(document.querySelectorAll('main button'))
        .find((button) => /^(Filters|الفلاتر)$/.test(button.textContent.trim()))
        ?.querySelector('span')?.getBoundingClientRect().width ?? 0);
      await expect(names).toHaveCount(9);
      expect(await activeDot()).toBe(0);
      await open.press('Enter');
      await expect(clear).toBeDisabled();
      await expect(view).toBeVisible();
      const positions = await browser.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('main dialog[open] button'));
        const bounds = (pattern: RegExp) => buttons.find((button) => pattern.test(button.textContent))!.getBoundingClientRect();
        const reset = bounds(/Clear filters|مسح الفلاتر/);
        const results = bounds(/View results|عرض النتائج/);
        return { equal: Math.abs(reset.width - results.width) < 1, resultsOnLeft: results.left < reset.left };
      });
      expect(positions).toEqual({ equal: true, resultsOnLeft: !english });
      await category.press('Enter');
      await browser.keyboard.press('Tab');
      await expect(search).toBeFocused();
      await seasonal.press('Space');
      await expect(seasonal).toBeChecked();
      await max.fill('29');
      await expect(browser).toHaveURL(/\/shop\?category=\d+&max_price=29&sort=price-asc$/);
      await view.tap();
      await expect(sheet).toBeHidden();
      expect(await activeDot()).toBeGreaterThan(0);
      await expect(names).toHaveText([CANDLE]);
      await open.tap();
      await expect(seasonal).toBeChecked();
      await expect(max).toHaveValue('29');
      await search.press('Escape');
      await expect(category).toHaveAttribute('aria-expanded', 'false');
      await expect(category).toBeFocused();
      await browser.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(open).toBeFocused();
      await expect(names).toHaveText([CANDLE]);
      await open.tap();
      await expect(seasonal).toBeChecked();
      await clear.tap();
      await expect(browser).toHaveURL('/shop?sort=price-asc');
      await expect(clear).toBeDisabled();
      await view.tap();
      await expect(names).toHaveCount(9);
    }
  });
}

test('a late category response cannot displace the newer results', async ({ app, browser, screen }) => {
  const panel = screen.getByRole('main').getByRole('complementary', 'الفلاتر');
  const names = screen.getByRole('main').getByRole('list', 'المنتجات').getByRole('heading');
  await app.open('/shop?sort=price-asc');
  await expect(names).toHaveCount(9);
  // Hold the first real category body after it has been read. Aborting fetch
  // can no longer prevent this completed request from resolving.
  await browser.evaluate(() => {
    const json = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await json.call(this);
      if (this.url.includes('/api/customers/search?category_id=')) {
        Response.prototype.json = json;
        await new Promise<void>((resolve) => {
          window.addEventListener('release-category', () => resolve(), { once: true });
          document.documentElement.dataset.categoryReady = 'true';
        });
      }
      return body;
    };
  });
  await panel.getByRole('button', /^التصنيف /).tap();
  await panel.getByRole('radio', GIFTS).tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.categoryReady)).toBe('true');
  await panel.getByRole('radio', 'مجموعة موسمية').tap();
  await expect(names).toHaveText([CANDLE, 'Gift Basket']);
  await browser.evaluate(async () => {
    window.dispatchEvent(new Event('release-category'));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(names).toHaveText([CANDLE, 'Gift Basket']);
});
