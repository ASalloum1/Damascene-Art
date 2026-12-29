import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { customerRequest, emptyCart } from './support/customer-api.ts';
import { budgetField, describeLine, next, pickProduct, productButton, stepHeading, wishField } from './support/customOrderForm.ts';
import { cartLink } from './support/header.ts';
import { focusedText } from './support/orders.ts';
import { escaped } from './support/regexp.mjs';
import { addPlacePhoto, chooseProduct, LAST_ONES, madePicture, makeButton, orderLink, pictured, picturePaths, prepareScene, shownPath, SHOWN_PRODUCT, whereField } from './support/scene.ts';

// What stands beside a finished picture of the page «المنتج في غرفتك» (src/in-room/Answer.tsx): its own product, which can be
// bought there, and the way to an order of it with a change. Pictures come from the stack's stand-in, never from a model.

const ADD = '**/api/customers/product-carts', DETAILS = '**/api/customers/products/details', LAST = /\/api\/customers\/scene\/customer-edits$/;
const FROM_ROOM = 'أضفنا الصورة التي صنعتها للمنتج في غرفتك';
const OTHER = 'Copper Tray';
const answer = (screen: Screen) => screen.getByRole('main').getByRole('region', 'صورتك');
const addButton = (screen: Screen) => answer(screen).getByRole('button', 'أضف إلى السلة');
const save = (screen: Screen) => answer(screen).getByRole('button', 'احفظ الصورة');
const another = (screen: Screen) => answer(screen).getByRole('button', 'جرّب مكاناً آخر');

async function make(screen: Screen, browser: Browser, words: string) {
  await expect(makeButton(screen)).toBeEnabled({ timeout: 10_000 });
  await whereField(screen).fill(words);
  await makeButton(screen).tap();
  await expect(madePicture(screen, words)).toBeVisible({ timeout: 10_000 });
  return (await shownPath(browser))!;
}
async function idOf(browser: Browser, name: string) {
  const { body } = await customerRequest(browser, '/api/customers/products');
  return (body.data.products as { id: number; name: string }[]).find((one) => one.name === name)!.id;
}

test('the product of a picture is added to the cart beside it, and a refusal is said there', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  await app.open('/scene-editor');
  await emptyCart(browser);
  const id = await idOf(browser, SHOWN_PRODUCT);
  await app.open('/scene-editor');
  await prepareScene(screen, 'على الطاولة');
  await make(screen, browser, 'على الطاولة');
  await expect(pictured(screen)).toHaveAttribute('href', `/products/${id}`);
  await expect(pictured(screen)).toContainText('$125');

  const [added] = await Promise.all([browser.waitForResponse(ADD), addButton(screen).tap()]);
  expect(added.status).toBe(201);
  await expect(answer(screen).getByText(/^صار في سلتك\./)).toBeVisible({ timeout: 10_000 });
  await expect(answer(screen).getByRole('link', 'افتح السلة')).toHaveAttribute('href', '/cart');
  await expect(cartLink(screen, 1)).toBeVisible();

  for (const [status, code, said] of [
    [422, 'cart_quantity_limit', 'أقصى كمية في الطلب الواحد 10، وفي سلتك منه 9. تواصل معنا'],
    [409, 'insufficient_stock', 'الكمية المطلوبة غير متوفرة حالياً. خفّض الكمية أو تواصل معنا'],
    [503, '', 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.'],
    [409, 'sold_out', 'هذا المنتج غير متوفر حالياً.'],
  ] as const) {
    await browser.route(ADD, (route) => route.fulfill({ status, json: { code, message: 'internal', max_quantity: 10, cart_count: 9 } }));
    await addButton(screen).tap();
    await expect(answer(screen).getByText(said, { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(answer(screen).getByText(/^صار في سلتك\./)).toHaveCount(0);
    await browser.unroute(ADD);
  }
  // It sold out: the button goes, the keyboard stands on the sentence, and it can still be ordered with a change.
  await expect(addButton(screen)).toHaveCount(0);
  expect(await focusedText(browser)).toBe('هذا المنتج غير متوفر حالياً.');
  await expect(pictured(screen)).toContainText('غير متوفر حالياً');
  await expect(pictured(screen)).not.toContainText('$');
  await expect(orderLink(screen)).toBeVisible();
  await expect(save(screen)).toBeVisible();
  await expect(another(screen)).toBeVisible();
  await emptyCart(browser);
});

test('a product that leaves the shop leaves the picture, and the picture can still be saved', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/scene-editor');
  await prepareScene(screen, 'قرب النافذة');
  await make(screen, browser, 'قرب النافذة');
  await browser.route(ADD, (route) => route.fulfill({ status: 404, json: { code: 'product_unavailable', message: 'internal' } }));
  await browser.route(DETAILS, (route) => route.fulfill({ status: 404, json: { message: 'Product not found.' } }));
  await addButton(screen).tap();
  await expect(answer(screen).getByText('لم يعد هذا المنتج متاحاً.', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(pictured(screen)).toHaveCount(0);
  await expect(addButton(screen)).toHaveCount(0);
  await expect(orderLink(screen)).toHaveCount(0);
  expect(await focusedText(browser)).toBe('لم يعد هذا المنتج متاحاً.');
  await expect(save(screen)).toBeVisible();
  await expect(another(screen)).toBeVisible();
});

test('an earlier picture stands with its own product, not with the one chosen since', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  const run = Date.now(), main = screen.getByRole('main'), chosen = main.getByRole('region', 'المنتج', { exact: true });
  await app.open('/scene-editor');
  await prepareScene(screen, 'x');
  const first = await make(screen, browser, `على الرف ${run}`);
  // A tab that has kept its picture since before pictures named their product asks the list for it.
  await browser.evaluate(() => {
    const key = Object.keys(sessionStorage).find((one) => one.startsWith('damascene.scene.draft.'))!, draft = JSON.parse(sessionStorage.getItem(key)!);
    delete draft.scene.product;
    addEventListener('pagehide', () => sessionStorage.setItem(key, JSON.stringify(draft)));
  });
  await app.open('/scene-editor');
  await expect(madePicture(screen, `على الرف ${run}`)).toBeVisible({ timeout: 10_000 });
  await expect(pictured(screen)).toBeVisible();
  await addPlacePhoto(screen);
  await chooseProduct(screen, OTHER);
  // Another product is chosen, and the picture on show is still of the first one.
  await expect(pictured(screen)).toBeVisible();
  const second = await make(screen, browser, `على الأرض ${run}`);
  await expect(pictured(screen, OTHER)).toBeVisible();
  await expect(pictured(screen)).toHaveCount(0);

  // After a reload the server says what each of them shows, and one that names no product can only be saved.
  await browser.route(LAST, async (route) => {
    const response = await route.fetch(), body = await response.json() as { edits: object[] };
    await route.fulfill({ status: response.status, json: { ...body, edits: [...body.edits.slice(0, 2), { id: 1, image_url: `${second}?nobody`, prompt: `بلا منتج ${run}`, product_id: null }] } });
  });
  await app.open('/scene-editor');
  await expect.poll(async () => (await picturePaths(browser, `${LAST_ONES} img`)).slice(0, 2), { timeout: 10_000 }).toEqual([second, first]);
  await main.getByRole('button', `أظهر الصورة: على الرف ${run}`).tap();
  await expect(pictured(screen)).toBeVisible();
  await expect(pictured(screen, OTHER)).toHaveCount(0);
  await expect(chosen).toContainText(OTHER);
  await expect(addButton(screen)).toBeVisible();
  // Another place is asked for with the product of this picture.
  await another(screen).tap();
  await expect(chosen).toContainText(SHOWN_PRODUCT);
  expect(await focusedText(browser)).toContain('صورة المكان');

  await main.getByRole('button', `أظهر الصورة: بلا منتج ${run}`).tap();
  await expect(madePicture(screen, `بلا منتج ${run}`)).toBeVisible();
  await expect(save(screen)).toBeVisible();
  await expect(answer(screen).getByRole('button')).toHaveCount(1);
  await expect(answer(screen).getByRole('link')).toHaveCount(0);
});

test('a picture goes along with an order of its product, and with nothing else', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/scene-editor');
  await prepareScene(screen, 'على الطاولة');
  await make(screen, browser, 'على الطاولة');
  const id = await idOf(browser, SHOWN_PRODUCT);

  // Opened in another tab, the link leaves nothing here that a later order would find.
  await browser.evaluate(() => {
    const link = document.querySelector('.rm-answer a[href*="/custom-order"]')!;
    addEventListener('click', (event) => event.preventDefault(), { once: true });
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  });
  expect(await browser.evaluate(() => Object.keys(sessionStorage).filter((key) => key.includes('scene.picture')))).toEqual([]);

  await orderLink(screen).tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id}`);
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT, { timeout: 10_000 });
  await describeLine(main, 1, 'أكبر قليلاً');
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText(FROM_ROOM)).toBeVisible({ timeout: 10_000 });
  await budgetField(main).fill('300');

  // The customer goes back for a better picture: it takes the place of the first, and what was written stays.
  await app.open('/scene-editor');
  await expect(orderLink(screen)).toBeVisible({ timeout: 10_000 });
  await orderLink(screen).tap();
  await expect(wishField(main, 1)).toHaveValue('أكبر قليلاً');
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText(FROM_ROOM)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/لم تبقَ صورتك/)).toHaveCount(0);

  // The order is now of another product, so the picture has left it.
  await browser.back();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await pickProduct(screen, main, 1, OTHER);
  await expect(productButton(main, 1)).toContainText(OTHER);
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText(FROM_ROOM)).toHaveCount(0);
  await expect(main.getByLabel('أضف صورة')).toBeEnabled();
});

test('a picture of the product as the customer wishes it stays the photo of the order', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/scene-editor');
  await prepareScene(screen, 'على الطاولة');
  const room = await make(screen, browser, 'على الطاولة');
  await orderLink(screen).tap();
  await describeLine(main, 1, 'أكبر قليلاً');
  await main.getByRole('button', 'أرني صورة له').tap();
  const wished = main.getByRole('img', `صورة المنتج كما تريده: ${SHOWN_PRODUCT}`);
  await expect(wished).toBeVisible({ timeout: 10_000 });
  const wish = new URL((await wished.getAttribute('src'))!, app.baseUrl).pathname;

  // The page loads again, so both files have to come from the server, and that of the room comes first.
  await browser.route(new RegExp(`${escaped(room)}(\\?|$)`), (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="77" height="60"/>' }));
  await browser.route(new RegExp(`${escaped(wish)}(\\?|$)`), async (route) => { await new Promise((resolve) => { setTimeout(resolve, 1000); }); await route.continue(); });
  await app.open('/scene-editor');
  const asked = browser.waitForResponse(new RegExp(escaped(room)));
  await orderLink(screen).tap();
  await asked;
  await expect(wishField(main, 1)).toHaveValue('أكبر قليلاً');
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج كما تريده')).toBeVisible({ timeout: 10_000 });
  // The stand-in's pictures are 48 wide.
  await expect.poll(() => browser.evaluate(() => { const photo = document.querySelector<HTMLImageElement>('.wr-niche img'); return photo?.src.startsWith('blob:') && photo.naturalWidth; })).toBe(48);
  await expect(main.getByText(FROM_ROOM)).toHaveCount(0);
});
