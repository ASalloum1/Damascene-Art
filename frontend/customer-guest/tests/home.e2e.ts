import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { apiAnswer } from './support/account.ts';

// #402: a scene of the home page is made from the photos of one product, which the site knows by name
// (src/pieces/products.ts). The five products come from E2ECustomerSceneProductsSeeder.
const SCENES = [
  { heading: 'كل صدفة قُصّت لمكانها', product: 'صندوق بأغصان الصدف الأبيض', price: '$190' },
  { heading: /^النجمة لا تُرسم،\s*بل تُقطع$/, product: 'صندوق موزاييك مثمّن', price: '$210' },
  { heading: 'هل تليق بفستاني؟', product: 'شنتة خشب بأربع نجوم من الصدف', price: '$140' },
  { heading: 'كم فنجاناً تحمل؟', product: 'صينية مثمّنة محفورة ومطعّمة بالصدف', price: '$130' },
  { heading: 'هل ألعب عليها فعلاً؟', product: 'صندوق طاولة زهر مطعّم بالصدف', price: '$260' },
];
type Listed = { data: { products: { id: number; name: string; in_stock: boolean }[] } };
const ON_SALE = '/api/customers/search', SOLD_OUT = '/api/customers/search?sold_out=1';

test('each scene of the home page leads to its own product, with the price of the shop', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  for (const { heading, product, price } of SCENES) {
    await expect(main.getByRole('region', heading).getByRole('link', `${product} ${price}`)).toHaveAttribute('href', /^\/products\/\d+$/);
  }
  const [box] = SCENES;
  await main.getByRole('region', box.heading).getByRole('link', `${box.product} ${box.price}`).tap();
  await expect(browser).toHaveURL(/\/products\/\d+$/);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(box.product);
});

test('a hidden product takes its scene with it, and a sold-out one keeps the scene without a price', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const [box, mosaic, clutch] = SCENES;
  await app.open('/');
  await expect(main.getByRole('region', box.heading)).toBeVisible();
  const [onSale, soldOut] = [await apiAnswer<Listed>(browser, ON_SALE), await apiAnswer<Listed>(browser, SOLD_OUT)];
  const gone = onSale.data.products.find((one) => one.name === mosaic.product)!;
  const list = (products: Listed['data']['products']) => ({ json: { ...onSale, data: { ...onSale.data, products } } });
  await browser.route('**/api/customers/search*', (route) => route.fulfill(new URL(route.request.url).searchParams.has('sold_out')
    ? list([...soldOut.data.products, { ...gone, in_stock: false }])
    : list(onSale.data.products.filter(({ name }) => name !== box.product && name !== mosaic.product))));
  await app.open('/');

  // The clutch comes after both, so the page has decided about them once it is here.
  await expect(main.getByRole('region', clutch.heading).getByRole('link', `${clutch.product} ${clutch.price}`)).toBeVisible();
  const scene = main.getByRole('region', mosaic.heading);
  await expect(scene.getByRole('link', mosaic.product, { exact: true })).toHaveAttribute('href', `/products/${gone.id}`);
  await expect(scene.getByRole('link', 'اطلبه كطلب مخصص')).toHaveAttribute('href', `/custom-order?product=${gone.id}`);
  await expect(scene).not.toContainText('$');
  await expect(main.getByRole('region', box.heading)).toHaveCount(0);
});
