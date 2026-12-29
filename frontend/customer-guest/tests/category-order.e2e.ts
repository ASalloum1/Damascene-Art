import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { kindButton, kindList } from './support/shop.ts';

// Seeded by backend/database/seeders/E2ECustomerCategoryOrderSeeder.php: the saved order puts
// «رف فارغ» (no product) and «منتجات مخفية» (only a product hidden online) between visible
// categories. Customers see only categories with a product they can see, in the saved order.
// The category of the home page's products (E2ECustomerSceneProductsSeeder) comes first.
const SAVED_ORDER = ['منتجات الصفحة الرئيسية', 'مجموعة موسمية', 'هدايا تقليدية', 'إكسسوارات منزلية', 'ديكور يدوي', 'منتجات اختبار الدفع'];
const HIDDEN = ['رف فارغ', 'منتجات مخفية', 'غير مصنف'];

test('a guest sees the categories in the saved order, without empty ones', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  for (const page of ['/', '/shop']) {
    await app.open(page);
    await kindButton(screen).tap({ timeout: 15_000 });
    await expect(browser.locator('.kind-menu li span:not(.sr):not([aria-hidden])')).toHaveText(['الكل', ...SAVED_ORDER]);
    // The list counts only the products a customer can see.
    await expect(kindList(screen).getByRole('link', /^هدايا تقليدية\s*منتجان$/)).toBeVisible();
    await expect(kindList(screen).getByRole('link', /^منتجات اختبار الدفع\s*منتج واحد$/)).toBeVisible();
    for (const name of HIDDEN) await expect(main.getByRole('link', new RegExp(name))).toHaveCount(0);
  }

  await app.open('/categories');
  await expect(browser.locator('main .kd-band strong')).toHaveText(SAVED_ORDER);
  await expect(main.getByRole('link', /^هدايا تقليدية\s*منتجان$/)).toHaveAttribute('href', /^\/categories\/\d+$/);
});

// Owner, 28 Dec 2026: the real shop has twelve categories, with names of two words, and more than ten products in one of them.
test('twelve categories stand in the footer with each name on one line, and a full one shows one row of small photos', async ({ app, browser, screen }) => {
  const names = ['صناديق صدف', 'صناديق موزاييك', 'صواني صدف', 'صواني موزاييك', 'شناتي خشب', 'طاولات زهر', 'طاولات خشب', 'فازات قيشاني', 'فناجين قيشاني', 'مرايا صدف', 'مصبات نحاس', 'بورتيكليه'];
  let full: { id: number } | undefined;
  await browser.route(/\/api\/customers\/categories(\?|$)/, async (route) => {
    const response = await route.fetch(), body = await response.json(), [one] = body.data.categories;
    full = one;
    await route.fulfill({ status: 200, json: { ...body, data: { ...body.data, categories: names.map((name, at) => ({ ...one, id: one.id + at * 1000, name, products_count: at ? 3 : 12 })) } } });
  });
  await browser.route(/\/api\/customers\/search(\?|$)/, async (route) => {
    await expect.poll(() => full).toBeTruthy();
    const response = await route.fetch(), body = await response.json(), products = body.data.products.filter((product: { images?: string[] }) => product.images?.length);
    const [first] = products;
    await route.fulfill({ status: 200, json: { ...body, data: { ...body.data, products: Array.from({ length: 12 }, (_, at) => ({ ...first, id: 9000 + at, category_id: full!.id, category: full, images: [`${first.images[0]}?copy=${at}`] })) } } });
  });
  await app.open('/categories');
  const footer = screen.getByRole('contentinfo');
  await expect(footer.getByRole('link', 'بورتيكليه')).toBeVisible({ timeout: 10_000 });
  await expect(browser.locator('.kd-rest img').first()).toBeVisible({ timeout: 10_000 });
  for (const width of [1440, 1024, 390]) {
    await browser.setViewport({ width, height: 900 });
    expect(await browser.evaluate((kinds) => {
      const links = [...document.querySelectorAll<HTMLElement>('footer nav a')].filter((link) => kinds.includes(link.textContent!.trim()));
      const lines = (link: HTMLElement) => { const words = document.createRange(); words.selectNodeContents(link); return new Set([...words.getClientRects()].map((box) => Math.round(box.top))).size; };
      const row = document.querySelector('.kd-rest')!, seen = [...row.querySelectorAll('img')].filter((photo) => photo.getBoundingClientRect().top < row.getBoundingClientRect().bottom - 1);
      return { links: links.length, broken: links.filter((link) => lines(link) > 1).map((link) => link.textContent), rows: new Set(seen.map((photo) => Math.round(photo.getBoundingClientRect().top))).size, wider: document.documentElement.scrollWidth > innerWidth };
    }, names), `at ${width}px`).toEqual({ links: 12, broken: [], rows: 1, wider: false });
  }
});
