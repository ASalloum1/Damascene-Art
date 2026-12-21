import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('the limit hint belongs to the quantity controls beside the gallery', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    app.open('/products/3'),
  ]);
  const { max_quantity: limit } = (await details.json()).data.product;
  const main = screen.getByRole('main');
  const gallery = main.getByRole('region', 'صور المنتج');
  await gallery.getByRole('button', 'الصورة التالية').tap();
  await expect(gallery.getByRole('img', 'Copper Tray، صورة 2')).toBeVisible();
  const increase = main.getByRole('button', 'زيادة الكمية');
  for (let count = 1; count < limit; count++) await increase.tap();
  await expect(increase).toBeDisabled();
  await expect(main.getByRole('link', 'أرسل طلب جملة')).toBeVisible();
  await expect(main.getByRole('button', 'أضف للسلة')).toBeEnabled();
  await agent.assert(
    'The gallery arrows and counter frame the product image. Beside it the wholesale and contact links read as inline guidance for the quantity selector, visually separate from the paired cart and wishlist buttons. The guidance and actions are legible without overlap.',
    { vision: 'only', timeout: 120_000 },
  );
});
