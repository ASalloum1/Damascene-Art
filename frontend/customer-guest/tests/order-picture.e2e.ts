import { test } from '@e2e-dev/web';
import type { App, Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Locator } from 'e2e';
import { budgetField, chooseCustomOrder, describeLine, next, pickProduct, pressNext, productButton, requestLine, reviewed, stepHeading, wishField } from './support/customOrderForm.ts';
import { SHOWN_PRODUCT } from './support/scene.ts';
import { customerRequest } from './support/customer-api.ts';

// A picture of a product of the shop as the customer wishes it, in the second step of a custom order (src/wish/WishPicture.tsx).
// Pictures go through the real server and come from the stand-in of scripts/e2e-stack.js, never from a model.

const MAKE = /\/api\/customers\/scene\/customer-edit$/, SEND = '**/api/customers/special-orders';
const WISH = 'اكتبوا عليها «محمد وسارة» بالصدف، بخط واضح في الأسفل';
const TRUE = 'صورة تقريبية صنعها الذكاء الاصطناعي، ونرفقها مع طلبك. يؤكد لك المتجر إمكانية التنفيذ والسعر قبل أن تدفع.';
const show = (main: Locator) => main.getByRole('button', 'أرني صورة له'), again = (main: Locator) => main.getByRole('button', 'أعد الصورة');
const picture = (main: Locator, name = SHOWN_PRODUCT) => main.getByRole('img', `صورة المنتج كما تريده: ${name}`);

const idOf = async (app: App, name: string) => {
  const { data } = await (await fetch(new URL('/api/customers/products', app.baseUrl))).json() as { data: { products: { id: number; name: string }[] } };
  return data.products.find((one) => one.name === name)!.id;
};
/** Remembers the fields of every form that the page sends. A file is remembered as its type. */
const rememberForms = (browser: Browser) => browser.addInitScript(() => {
  const send = window.fetch;
  Object.assign(window, { forms: [] as object[] });
  window.fetch = (address, init) => {
    if (init?.method === 'POST' && init.body instanceof FormData) (window as unknown as { forms: object[] }).forms.push(Object.fromEntries([...init.body.entries()].map(([key, value]) => [key, typeof value === 'string' ? value : value.type])));
    return send(address, init);
  };
});
const forms = (browser: Browser) => browser.evaluate(() => (window as unknown as { forms: Record<string, string>[] }).forms) as Promise<Record<string, string>[]>;
/** Holds the server's work on a picture until the returned function is called. */
async function hold(browser: Browser) {
  let release = () => {};
  const free = new Promise<void>((resolve) => { release = resolve; });
  await browser.route(MAKE, async (route) => { await free; await route.continue(); });
  return release;
}

test('a picture outage leaves the wish in the form and explains it once', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), product = await idOf(app, SHOWN_PRODUCT);
  await browser.route(MAKE, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.down' } }));
  await app.open(`/custom-order?product=${product}`);
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT);
  await describeLine(main, 1, WISH);
  await show(main).tap();
  await expect(main.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.')).toBeVisible();
  await expect(wishField(main, 1)).toHaveValue(WISH);
});

test('from its page a product is ordered with a name: the picture of it goes with the request, and the name as text', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), product = await idOf(app, SHOWN_PRODUCT);
  await rememberForms(browser);
  await app.open(`/products/${product}`);
  await main.getByRole('link', 'اطلبه باسمك أو بتعديل تريده').tap();
  await expect(browser).toHaveURL(`/custom-order?product=${product}`);
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT);
  await expect(main.getByText('اسم أو كتابة، حفر ليزر أو صدف، لون آخر، مقاس آخر…')).toBeVisible();
  await expect(main.getByText('صورة تقريبية يصنعها الذكاء الاصطناعي في نحو نصف دقيقة.')).toBeVisible();

  // Without a wish there is nothing to draw.
  await show(main).tap();
  await expect(main.getByText('اكتب أولاً ما تريد أن نغيّره، أو الاسم الذي تريده عليه.')).toBeVisible();
  await expect(wishField(main, 1)).toBeFocused();
  expect(await forms(browser)).toEqual([]);

  await describeLine(main, 1, WISH);
  await expect(main.getByText('اكتب أولاً ما تريد أن نغيّره، أو الاسم الذي تريده عليه.')).toHaveCount(0);
  await show(main).tap();
  await expect(picture(main)).toBeVisible({ timeout: 10_000 });
  await expect(browser.locator('main .wr-drawn figcaption')).toHaveText(TRUE);
  await expect(again(main)).toBeVisible();
  await expect(main.getByText(/^غيّر ما كتبته، ثم اطلب صورة جديدة\. بقيت لك [\d,]+ صورة? اليوم\.$/)).toBeVisible();
  // Made from the product's own photo and the customer's words, and nothing beside it is a price.
  expect(await forms(browser)).toEqual([{ source_type: 'catalog', source_product_id: String(product), prompt: WISH }]);
  await expect(main.getByText(/^\$/)).toHaveCount(0);

  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج كما تريده')).toBeVisible();
  await budgetField(main).fill('120');
  await next(main, 'مراجعة وإرسال');
  await expect(reviewed(browser, 'المنتج')).toContainText(WISH);
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('أضفنا الصورة التي صنعتها للمنتج كما تريده');
  await expect(reviewed(browser, 'صورة مرجعية')).not.toContainText('صنعنا هذه الصورة قبل أن تغيّر');
  const [answer] = await Promise.all([browser.waitForResponse(SEND), main.getByRole('button', 'إرسال الطلب').tap()]);
  expect(answer.status).toBe(201);
  const sent = (await answer.json()).data.special_order;
  expect(sent.items).toHaveLength(1);
  expect(sent.items[0]).toMatchObject({ product: { id: product }, description: WISH });
  expect(sent.photo_url).toMatch(/^\/storage\/special-orders\//);
  expect((await forms(browser)).at(-1)).toMatchObject({ photo: 'image/jpeg' });
});

test('the customer goes on while the picture is made, takes it off again, and a reload loses neither the words nor the picture', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), product = await idOf(app, SHOWN_PRODUCT), release = await hold(browser);
  await app.open(`/custom-order?product=${product}`);
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT);
  await describeLine(main, 1, WISH);
  await show(main).tap();
  await expect(main.getByRole('status').filter({ hasText: 'تستطيع أن تكمل طلبك، ونضيف الصورة إليه حين تجهز.' })).toBeVisible();
  await expect(show(main)).toHaveCount(0);
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('نصنع الصورة الآن، وتصير صورتك المرجعية حين تجهز.')).toBeVisible();
  await expect(main.getByLabel('أضف صورة')).toBeDisabled();
  await budgetField(main).fill('120');
  await next(main, 'مراجعة وإرسال');
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('ما زلنا نصنع الصورة. إن أرسلت طلبك قبل أن تجهز، يصل بلا صورة.');
  release();
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('أضفنا الصورة التي صنعتها للمنتج كما تريده', { timeout: 10_000 });

  // Another one is asked for. Until it is ready, the first is still the photo, and the review says so.
  await main.getByRole('button', 'تعديل: المنتج').tap();
  await browser.unroute(MAKE);
  const releaseSecond = await hold(browser);
  await again(main).tap();
  await expect(again(main)).toHaveCount(0);
  await next(main, 'الميزانية والصورة');
  await next(main, 'مراجعة وإرسال');
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('إن أرسلت طلبك قبل أن تجهز، يصل بهذه الصورة.');
  await expect(reviewed(browser, 'صورة مرجعية')).not.toContainText('يصل بلا صورة');
  releaseSecond();
  await expect(reviewed(browser, 'صورة مرجعية')).not.toContainText('يصل بهذه الصورة', { timeout: 10_000 });

  // The page loads again: the words and the picture are still there, from its first step.
  await browser.reload();
  await expect(wishField(main, 1)).toHaveValue(WISH);
  await expect(picture(main)).toBeVisible();
  await describeLine(main, 1, 'لون أغمق');
  await next(main, 'الميزانية والصورة');
  await next(main, 'مراجعة وإرسال');
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('صنعنا هذه الصورة قبل أن تغيّر ما كتبته. يعتمد المتجر على ما كتبته.');

  await main.getByRole('button', 'تعديل: صورة مرجعية').tap();
  await main.getByRole('button', 'إزالة الصورة').tap();
  await expect(main.getByLabel('أضف صورة')).toBeEnabled();
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج كما تريده')).toHaveCount(0);
  await browser.back();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(show(main)).toBeVisible();
  await expect(picture(main)).toHaveCount(0);
});

test('only one product of the shop has a picture, and the picture leaves the order with it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await describeLine(main, 1, 'علبة صغيرة من خشب الجوز');
  await expect(show(main)).toHaveCount(0);
  await pickProduct(screen, main, 1, SHOWN_PRODUCT);
  await show(main).tap();
  await expect(picture(main)).toBeVisible({ timeout: 10_000 });

  // Beside a second product there is nothing to ask for, and the picture is still the photo of the request.
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await expect(again(main)).toHaveCount(0);
  await main.getByRole('button', 'إزالة المنتج 2').tap();
  await expect(picture(main)).toBeVisible();

  await requestLine(main, 1).getByRole('button', 'لا أريد هذا المنتج، أصف ما أريد').tap();
  await expect(picture(main)).toHaveCount(0);
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج كما تريده')).toHaveCount(0);
  await browser.back();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await pickProduct(screen, main, 1, 'Copper Tray');
  await expect(show(main)).toBeVisible();
});

test('nothing is written on painted tile: the page says why, and a wish for a name brings no picture', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), why = /القيشاني لا يُحفر، لذلك لا نضع عليه اسماً ولا كتابة/;
  await app.open('/shop?q=Ceramic');
  await main.getByRole('link', /Ceramic Vase/).first().tap();
  await main.getByRole('link', 'اطلبه بتعديل تريده').tap();
  await expect(productButton(main, 1)).toContainText('Ceramic Vase', { timeout: 10_000 });
  await expect(main.getByText(why)).toHaveCount(1);
  await expect(main.getByText(/اسم أو كتابة/)).toHaveCount(0);
  await show(main).tap();
  await expect(main.getByText('اكتب أولاً ما تريد أن نغيّره.', { exact: true })).toBeVisible();

  await wishField(main, 1).fill('اكتبوا عليها اسم نور بالأزرق');
  const [answer] = await Promise.all([browser.waitForResponse(/\/scene\/customer-edit$/), show(main).tap()]);
  expect(answer.status).toBe(422);
  await expect(main.getByRole('alert').filter({ hasText: why })).toBeVisible();
  await expect(picture(main)).toHaveCount(0);
});

test('a wish that the assistant hands over fills the form in: the name as text, and the picture', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), product = await idOf(app, SHOWN_PRODUCT);
  await app.open('/custom-order');
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible({ timeout: 10_000 });
  const owner = (await customerRequest(browser, '/api/customers/me')).body.data.user.id;
  const handOver = (picture: object) => browser.evaluate((made: string) => { sessionStorage.setItem('damascene.picture.wish', made); }, JSON.stringify({ owner, picture }));
  await handOver({ id: 1, address: '/api/customers/no-such-picture', product, asked: { text: 'محمد وسارة', hand: 'naskh', craft: 'shell', wish: 'لون أغمق' } });
  await app.open(`/custom-order?product=${product}`);
  await expect(wishField(main, 1)).toHaveValue('لون أغمق\nالكتابة على المنتج: «محمد وسارة»\nشكل الخط: نسخ\nطريقة الكتابة: صدف');
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT);
  await expect(again(main)).toBeVisible();

  // This picture is on the server no more. The request says so once, and then goes without it.
  await next(main, 'الميزانية والصورة');
  await budgetField(main).fill('120');
  await next(main, 'مراجعة وإرسال');
  let sent = 0;
  await browser.route(SEND, async (route) => { if (route.request.method === 'POST') sent += 1; await route.continue(); });
  await main.getByRole('button', 'إرسال الطلب').tap();
  await expect(main.getByRole('alert')).toContainText('لم تعد الصورة التي صنعتها محفوظة. أرسل طلبك بدونها، أو اصنع صورة جديدة.');
  expect(sent).toBe(0);
  const [answer] = await Promise.all([browser.waitForResponse(SEND), main.getByRole('button', 'إرسال الطلب').tap()]);
  expect(answer.status).toBe(201);
  expect((await answer.json()).data.special_order.photo_url).toBeNull();
});

test('on a phone the picture stands under its button, and a refusal or a full day is said there', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  const main = screen.getByRole('main'), product = await idOf(app, SHOWN_PRODUCT);
  await app.open(`/custom-order?product=${product}`);
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT);
  await describeLine(main, 1, WISH);
  let refuse = true;
  await browser.route(MAKE, async (route) => { if (refuse) await route.fulfill({ status: 503, json: {} }); else await route.continue(); });
  await show(main).tap();
  await expect(main.getByRole('alert')).toBeVisible();
  await expect(wishField(main, 1)).toHaveValue(WISH);
  refuse = false;
  await show(main).tap();
  await expect(picture(main)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect(browser.locator('main .wr-here figcaption')).toHaveText(TRUE);
  await expect(browser.locator('main .wr-drawn')).not.toBeVisible();
  const places = await browser.evaluate(() => ['.wr-ask', '.wr-here', '.wr-from'].map((one) => document.querySelector(one)!.getBoundingClientRect().top)) as number[];
  expect(places).toEqual([...places].sort((one, other) => one - other));
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await browser.route(/\/api\/customers\/scene\/customer-edits/, async (route) => {
    await route.fulfill({ status: 200, json: { edits: [], allowance: { daily_limit: 5, remaining: 0, resets_at: new Date(Date.now() + 2.5 * 3_600_000).toISOString() } } });
  });
  await browser.reload();
  await expect(picture(main)).toBeVisible();
  await expect(main.getByText('وصلت إلى الحد اليومي، وهو 5 صور. تستطيع صنع صورة جديدة بعد 3 ساعات.')).toBeVisible();
  await expect(again(main)).toBeDisabled();
  await pressNext(main);
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
});
