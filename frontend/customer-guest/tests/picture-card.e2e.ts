import { test } from '@e2e-dev/web';
import type { App, Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import type { Picture } from '../src/picture/types.ts';
import { next, wishField } from './support/customOrderForm.ts';
import { PLACE_PHOTO, SHOWN_PRODUCT } from './support/scene.ts';
import { customerRequest } from './support/customer-api.ts';

// The card of a picture that the assistant shows in the conversation (src/picture/PictureCard.tsx), on a page that holds
// nothing but cards (fixtures/picture-card.jsx). Pictures go through the real server and come from the stand-in of
// scripts/e2e-stack.js, never from a model.

const PAGE = '/tests/fixtures/picture-card.html', MAKE = /\/api\/customers\/scene\/customer-edit$/;
type Card = { id: string; picture: Picture; among?: number[] };
const writing: Picture = { kind: 'writing', product: null, text: 'محمد وسارة', hand: null, craft: null, wish: '', ready: false };

/** Opens the conversation with these cards. They get the numbers that the products have in this shop. */
async function openCards(app: App, browser: Browser, names: string[], cards: (ids: number[]) => Card[]) {
  await app.open(PAGE);
  const ids = await browser.evaluate(async (names: string[]) => {
    const { data } = await (await fetch('/api/customers/products')).json() as { data: { products: { id: number; name: string }[] } };
    return names.map((name) => data.products.find((one) => one.name === name)!.id);
  }, names) as number[];
  await browser.evaluate((stage: string) => { localStorage.setItem('stage', stage); }, JSON.stringify(cards(ids)));
  await app.open(PAGE);
  return ids;
}
const kept = (browser: Browser) => browser.evaluate(() => JSON.parse(localStorage.getItem('stage')!)) as Promise<Card[]>;
const cardAt = (screen: Screen, index = 0) => screen.getByRole('main').getByRole('region').nth(index);
const show = (scope: Pick<Screen, 'getByRole'>) => scope.getByRole('button', 'أرني الصورة');

test('a name is asked for on one card, drawn on the product, and taken into an order as text', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    const send = window.fetch;
    Object.assign(window, { asked: [] as object[] });
    window.fetch = (address, init) => {
      if (init?.method === 'POST' && init.body instanceof FormData) (window as unknown as { asked: object[] }).asked.push(Object.fromEntries(init.body.entries()));
      return send(address, init);
    };
  });
  const [product] = await openCards(app, browser, [SHOWN_PRODUCT], ([id]) => [{ id: 'one', picture: { ...writing, product: id } }]);
  const card = cardAt(screen), hands = card.getByRole('group', 'شكل الخط');
  await expect(card.getByRole('link', new RegExp(SHOWN_PRODUCT))).toBeVisible();
  await expect(card.getByRole('textbox', 'الاسم، بالعربية أو بالإنكليزية')).toHaveValue('محمد وسارة');
  await expect(hands.getByRole('radio', 'نسخ')).toBeChecked();
  await hands.getByText('محمد وسارة').nth(2).tap();
  await expect(hands.getByRole('radio', 'كوفي')).toBeChecked();
  await card.getByText('حفر ليزر').tap();

  const [answer] = await Promise.all([browser.waitForResponse(MAKE), show(card).tap()]);
  expect(answer.status).toBe(200);
  const { id, image_url } = await answer.json() as { id: number; image_url: string };
  expect(await browser.evaluate(() => (window as unknown as { asked: object[] }).asked)).toEqual([{ source_type: 'catalog', source_product_id: String(product), text: 'محمد وسارة', hand: 'kufi', craft: 'laser' }]);

  const made = { id, address: new URL(image_url).pathname, product, asked: { text: 'محمد وسارة', hand: 'kufi', craft: 'laser', wish: '' } };
  const picture = card.getByRole('img', `${SHOWN_PRODUCT}، «محمد وسارة»، كوفي، حفر ليزر`);
  await expect(picture).toBeVisible();
  await expect(card.getByText('صورة تقريبية صنعها الذكاء الاصطناعي. يؤكد لك المتجر إمكانية التنفيذ والسعر قبل أن تدفع.')).toBeVisible();
  // Beside a picture that is not the product stands no price.
  await expect(card.getByText(/\$/)).toHaveCount(0);

  // The conversation has the picture now, so a reload asks for nothing again.
  await expect.poll(async () => (await kept(browser))[0].picture.made).toEqual(made);
  await app.open(PAGE);
  await expect(picture).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.querySelector<HTMLImageElement>('.pc-picture')?.naturalWidth)).toBeGreaterThan(0);
  expect(await browser.evaluate(() => (window as unknown as { asked: object[] }).asked)).toEqual([]);

  await card.getByRole('button', 'اطلبه هكذا').tap();
  await expect(screen.getByRole('status').filter({ hasText: '/custom-order' })).toHaveText(`/custom-order?product=${product}`);
  const owner = (await customerRequest(browser, '/api/customers/me')).body.data.user.id;
  expect(JSON.parse(await browser.evaluate(() => sessionStorage.getItem('damascene.picture.wish')) as string)).toEqual({ owner, picture: made });

  // The real form, in the same tab: the name is text in it, and the picture is its photo.
  await app.open(`/custom-order?product=${product}`);
  const main = screen.getByRole('main');
  await expect(wishField(main, 1)).toHaveValue('الكتابة على المنتج: «محمد وسارة»\nشكل الخط: كوفي\nطريقة الكتابة: حفر ليزر');
  await expect(main.getByRole('img', `صورة المنتج كما تريده: ${SHOWN_PRODUCT}`)).toBeVisible({ timeout: 10_000 });
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج كما تريده')).toBeVisible();
  await expect(main.getByRole('button', 'إزالة الصورة')).toBeVisible();
});

test('without a name nothing is made, and a name in Latin letters has no Arabic hand', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openCards(app, browser, [SHOWN_PRODUCT], ([id]) => [{ id: 'one', picture: { ...writing, product: id, text: '' } }]);
  let asked = 0;
  await browser.route(MAKE, async (route) => { asked += 1; await route.fulfill({ status: 503, json: {} }); });
  const card = cardAt(screen), name = card.getByRole('textbox', 'الاسم، بالعربية أو بالإنكليزية');
  await expect(card.getByRole('group', 'شكل الخط')).toBeVisible();
  await show(card).tap();
  await expect(card.getByText('اكتب الاسم الذي تريده على المنتج.')).toBeVisible();
  await expect(name).toBeFocused();
  expect(asked).toBe(0);
  await name.fill('Sara');
  await expect(card.getByText('اكتب الاسم الذي تريده على المنتج.')).toHaveCount(0);
  await expect(card.getByRole('group', 'شكل الخط')).toHaveCount(0);
  await expect(card.getByRole('group', 'طريقة الكتابة')).toBeVisible();

  // The server cannot: the card says so, and what was typed is still there.
  await show(card).tap();
  await expect(card.getByRole('alert')).toBeVisible();
  await expect(name).toHaveValue('Sara');
  expect(asked).toBe(1);
  expect((await kept(browser))[0].picture).toMatchObject({ text: 'Sara', hand: null, craft: 'shell' });
});

test('on copper a name is never offered in shell, and on painted tile not at all', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (address, init) => {
      if (init?.method === 'POST' && init.body instanceof FormData) sessionStorage.setItem('asked', JSON.stringify(Object.fromEntries(init.body.entries())));
      return send(address, init);
    };
  });
  const [tray] = await openCards(app, browser, ['Copper Tray', 'Ceramic Vase', SHOWN_PRODUCT], (all) => [
    { id: 'copper', picture: { ...writing, product: all[0], craft: 'shell' } }, { id: 'tile', picture: { ...writing, product: all[1] } }, { id: 'which', picture: writing, among: all },
  ]);
  const copper = cardAt(screen), tile = cardAt(screen, 1), which = cardAt(screen, 2);
  await expect(copper.getByRole('group', 'شكل الخط')).toBeVisible();
  await expect(copper.getByRole('group', 'طريقة الكتابة')).toHaveCount(0);
  await expect(tile.getByText(/^القيشاني لا يُحفر/)).toBeVisible();
  await expect(tile.getByRole('link', /Ceramic Vase/)).toBeVisible();
  await expect(show(tile)).toHaveCount(0);
  await expect(which.getByRole('listitem')).toHaveCount(2);

  await Promise.all([browser.waitForResponse(MAKE), show(copper).tap()]);
  expect(await browser.evaluate(() => JSON.parse(sessionStorage.getItem('asked')!))).toEqual({ source_type: 'catalog', source_product_id: String(tray), text: 'محمد وسارة', hand: 'naskh' });
});

test('a laser choice made before choosing copper stays out of the picture and its caption', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openCards(app, browser, ['Copper Tray'], ([id]) => [{ id: 'later', picture: { ...writing, craft: 'laser' }, among: [id] }]);
  const card = cardAt(screen);
  await card.getByRole('button', /Copper Tray/).tap();
  await Promise.all([browser.waitForResponse(MAKE), show(card).tap()]);
  await expect.poll(async () => (await kept(browser))[0].picture.made?.asked.craft).toBe(null);
  await expect(card.getByText(/حفر ليزر/)).toHaveCount(0);
});

test('a saved picture waits for the product before it can ask for shell', { session: 'customer' }, async ({ app, browser, screen }) => {
  const lookup = Promise.withResolvers<void>();
  await browser.route('**/api/customers/search', async (route) => { await lookup.promise; await route.continue(); });
  const allowance = browser.waitForResponse(/\/api\/customers\/scene\/customer-edits/);
  try {
    await openCards(app, browser, ['Copper Tray'], ([product]) => [{ id: 'old', picture: { ...writing, product, craft: 'shell', ready: true } }]);
    await allowance;
    await expect(show(cardAt(screen))).toBeDisabled();
  } finally { lookup.resolve(); }
  await expect(show(cardAt(screen))).toBeEnabled();
  await Promise.all([browser.waitForResponse(MAKE), show(cardAt(screen)).tap()]);
  await expect.poll(async () => (await kept(browser))[0].picture.made?.asked.craft).toBe(null);
});

test('a guest can fill the card in, and signs in instead of asking for the picture', async ({ app, browser, screen }) => {
  await openCards(app, browser, [SHOWN_PRODUCT], ([id]) => [{ id: 'one', picture: { ...writing, product: id } }]);
  const card = cardAt(screen);
  await expect(card.getByText('sign in first')).toBeVisible();
  await expect(show(card)).toHaveCount(0);
  await card.getByRole('group', 'طريقة الكتابة').getByText('حفر ليزر').tap();
  await expect.poll(async () => (await kept(browser))[0].picture.craft).toBe('laser');
});

test('one picture is made at a time, and it is there after the window was closed or the page loaded again', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openCards(app, browser, [SHOWN_PRODUCT, 'Copper Tray'], ([first, second]) => [
    { id: 'one', picture: { ...writing, kind: 'change', product: first, text: '', wish: 'لون أغمق [slow]', ready: true } },
    { id: 'two', picture: { ...writing, product: second, text: 'Copper' } },
  ]);
  const first = cardAt(screen), second = cardAt(screen, 1), window = screen.getByRole('button', 'window');
  await expect(first.getByText(/^تحتاج نحو نصف دقيقة\. بقيت لك [\d,]+ صورة اليوم\.$/)).toBeVisible();
  await expect(first.getByRole('textbox')).toHaveCount(0);
  await show(first).tap();
  await expect(first.getByText('نصنع الصورة الآن…').first()).toBeVisible();
  await expect(show(second)).toBeDisabled();
  await expect(second.getByText('نصنع لك صورة أخرى الآن. تستطيع طلب هذه حين تجهز.')).toBeVisible();
  await window.tap();
  await expect(first).toHaveCount(0);
  await window.tap();
  await expect(first.getByRole('img', SHOWN_PRODUCT)).toBeVisible({ timeout: 10_000 });
  await expect(show(second)).toBeEnabled();

  // This time the page goes away while the picture is made. The server finishes it, and the list has it.
  await second.getByRole('textbox').fill('Copper [slow]');
  let sent = 0;
  await browser.route(MAKE, async (route) => { sent += 1; await route.continue(); });
  await show(second).tap();
  await expect.poll(() => sent).toBe(1);
  await new Promise((done) => { setTimeout(done, 500); }); // it has left the browser, and the server has it
  expect((await kept(browser))[1].picture.made).toBeUndefined();
  await app.open(PAGE);
  await expect(second.getByRole('img', 'Copper Tray، «Copper [slow]»')).toBeVisible({ timeout: 15_000 });
  expect(sent).toBe(1);
});

test('a room is shown from a photo that this page alone keeps, and can be changed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const [first] = await openCards(app, browser, [SHOWN_PRODUCT, 'Copper Tray'], ([first, second]) => [
    { id: 'one', picture: { ...writing, kind: 'room', product: first, text: '', wish: 'على الطاولة' } },
    { id: 'two', picture: { ...writing, kind: 'room', product: second, text: '', ready: true } },
  ]);
  const room = cardAt(screen), next = cardAt(screen, 1);
  await expect(room.getByText('تحتاج الصورة نحو نصف دقيقة. لا نحفظ صورة غرفتك.')).toBeVisible();
  await expect(next.getByRole('button', 'أضف صورة غرفتك')).toBeVisible();
  await room.getByRole('button', 'أضف صورة غرفتك').setInputFiles(PLACE_PHOTO);
  await expect(room.getByRole('img', `المنتج في غرفتك، ${SHOWN_PRODUCT}`)).toBeVisible({ timeout: 10_000 });
  await expect(room.getByText('صورة تقريبية صنعها الذكاء الاصطناعي. المنتج الحقيقي كما في صفحته.')).toBeVisible();
  await expect(room.getByRole('button', 'اطلبه هكذا')).toHaveCount(0);

  // The same photo serves for the next product, or another one does.
  await expect(next.getByRole('button', 'غيّر الصورة')).toBeVisible();
  await show(next).tap();
  await expect(next.getByRole('img', 'المنتج في غرفتك، Copper Tray')).toBeVisible({ timeout: 10_000 });
  const before = (await kept(browser))[0].picture.made!.id;
  await room.getByRole('button', 'جرّب مكاناً آخر').setInputFiles(PLACE_PHOTO);
  await expect.poll(async () => (await kept(browser))[0].picture.made!.id, { timeout: 10_000 }).toBeGreaterThan(before);
  await room.getByRole('link', 'افتح صفحة المنتج').tap();
  await expect(screen.getByRole('status').filter({ hasText: '/products' })).toHaveText(`/products/${first}`);
});

test('a card asks which product is meant, and says when the pictures of the day are used up', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(/\/api\/customers\/scene\/customer-edits/, async (route) => {
    await route.fulfill({ status: 200, json: { edits: [], allowance: { daily_limit: 5, remaining: 0, resets_at: new Date(Date.now() + 2.5 * 3_600_000).toISOString() } } });
  });
  const [, tray] = await openCards(app, browser, [SHOWN_PRODUCT, 'Copper Tray'], (among) => [{ id: 'one', picture: writing, among }]);
  const card = cardAt(screen);
  await expect(card.getByText('أي منتج تقصد؟')).toBeVisible();
  await expect(card.getByRole('listitem')).toHaveCount(2);
  await card.getByRole('button', /^Copper Tray/).tap();
  await expect(card.getByRole('textbox')).toHaveValue('محمد وسارة');
  expect((await kept(browser))[0].picture.product).toBe(tray);
  await expect(card.getByText('وصلت إلى الحد اليومي، وهو 5 صور. تستطيع صنع صورة جديدة بعد 3 ساعات.')).toBeVisible();
  await expect(show(card)).toBeDisabled();
});
