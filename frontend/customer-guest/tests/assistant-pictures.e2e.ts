import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import type { Picture } from '../src/picture/types.ts';
import { signInAs } from './support/account.ts';
import { openChat, send, usePreferences } from './support/assistant.ts';
import { productButton, wishField } from './support/customOrderForm.ts';
import { pageLook } from './support/looks.ts';
import { PLACE_PHOTO, SHOWN_PRODUCT } from './support/scene.ts';

// A picture of a product as the customer wishes it, asked for in the conversation (#199): the window with the card of
// src/picture/, the real /api/customers/chat and scene routes, and the stand-ins in place of the models. What the card
// does by itself is tested in picture-card.e2e.ts.

const PHONE = { width: 390, height: 844 }, MAKE = /\/api\/customers\/scene\/customer-edit$/;
const CHANGE_IT = 'هل تريد أن تغيّر شيئاً؟ اكتبه لي.', NAME = 'الاسم، بالعربية أو بالإنكليزية';
/** One of three products whose name has «صندوق». */
const BOX = 'صندوق موزاييك مثمّن';
const lastPicture = (browser: Browser) => browser.evaluate(() => (JSON.parse(localStorage.getItem('damascene.chatbot.transcript') ?? '[]') as { picture?: object }[]).at(-1)?.picture) as Promise<Picture | undefined>;
/** How many pictures were asked for since the page was loaded. Each one costs money. */
const pictures = (browser: Browser) => browser.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => /\/customer-edit$/.test(name)).length);

test('the assistant picture card says the service is down without asking twice', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(MAKE, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.down' } }));
  await app.open('/faq');
  const drawer = await openChat(screen), card = drawer.getByRole('region', new RegExp(SHOWN_PRODUCT));
  await send(drawer, `بدي هاد مكتوب عليه محمد وسارة [picture:writing:${SHOWN_PRODUCT}:محمد وسارة]`);
  await card.getByRole('button', 'أرني الصورة').tap();
  await expect(card.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.')).toBeVisible();
  expect(await pictures(browser)).toBe(1);
});

test('a name on a product: one card asks, a press makes the picture, and a change begins from what was chosen', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen), cards = drawer.getByRole('region', new RegExp(SHOWN_PRODUCT));
  await send(drawer, `بدي هاد مكتوب عليه محمد وسارة [picture:writing:${SHOWN_PRODUCT}:محمد وسارة]`);

  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole('textbox', NAME)).toHaveValue('محمد وسارة');
  await expect(drawer.getByText(CHANGE_IT)).toHaveCount(0);
  await cards.getByText('حفر ليزر').tap();
  await expect.poll(async () => (await lastPicture(browser))?.craft).toBe('laser');
  expect(await pictures(browser)).toBe(0);

  await cards.getByRole('button', 'أرني الصورة').tap();
  await expect(cards.getByRole('img', `${SHOWN_PRODUCT}، «محمد وسارة»، نسخ، حفر ليزر`)).toBeVisible({ timeout: 10_000 });
  await expect(cards.getByRole('button', 'اطلبه هكذا')).toBeVisible();
  await expect(drawer.getByText(CHANGE_IT)).toBeVisible();
  await expect.poll(async () => (await lastPicture(browser))?.made?.asked).toEqual({ text: 'محمد وسارة', hand: 'naskh', craft: 'laser', wish: '' });

  // The change is a new card that asks nothing again: what was chosen before goes on, and only a press makes the picture.
  await send(drawer, 'خلي الاسم أكبر [picture:change::]');
  await expect(cards).toHaveCount(2);
  const next = cards.nth(1);
  await expect(next.getByRole('textbox')).toHaveCount(0);
  await expect(next.getByRole('button', 'أرني الصورة')).toBeVisible();
  await expect.poll(async () => (await lastPicture(browser))?.wish).toBe('خلي الاسم أكبر');
  expect(await lastPicture(browser)).toMatchObject({ text: 'محمد وسارة', hand: 'naskh', craft: 'laser', ready: true });
  expect(await pictures(browser)).toBe(1);
  // Under the picture that is there, and not yet under the new card.
  await expect(drawer.getByText(CHANGE_IT)).toHaveCount(1);
});

test('between several products a press chooses, and the page of the product stays closed', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, 'بدي صندوق عليه اسم ليان [picture:writing:صندوق:ليان]');

  const card = drawer.getByRole('region', 'صورة المنتج كما تريده'), rows = card.getByRole('listitem');
  await expect(card.getByText('أي منتج تقصد؟')).toBeVisible();
  await expect(rows).toHaveCount(3);
  // The rows of the card stand in the place of those that lead to a product's page.
  await expect(drawer.getByRole('link', /صندوق/)).toHaveCount(0);
  await rows.getByRole('button', new RegExp(`^${BOX}`)).tap();
  const chosen = drawer.getByRole('region', `صورة المنتج كما تريده: ${BOX}`);
  await expect(chosen.getByRole('textbox', NAME)).toHaveValue('ليان');
  await expect(chosen).toBeFocused(); // so it is read out which one was chosen
  expect(await browser.evaluate(() => location.pathname)).toBe('/faq');
  expect(await pictures(browser)).toBe(0);
});

test('«اطلبه هكذا» fills in the form that stands open behind the window already, and leaves it to the customer', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen), card = drawer.getByRole('region', new RegExp(SHOWN_PRODUCT)), main = screen.getByRole('main');
  await send(drawer, `بدي هاد مكتوب عليه ليان [picture:writing:${SHOWN_PRODUCT}:ليان]`);
  await card.getByRole('button', 'أرني الصورة').tap();
  await expect(card.getByRole('button', 'اطلبه هكذا')).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await lastPicture(browser))?.made?.product).toBeGreaterThan(0);
  const product = (await lastPicture(browser))!.product;

  // The same product, with a wish of its own and no picture.
  await app.open(`/custom-order?product=${product}`);
  await wishField(main, 1).fill('بلون أغمق');
  await expect(main.getByRole('img', /^صورة المنتج كما تريده/)).toHaveCount(0);
  // The button of the assistant stays away from this page, and words in the page and in the footer lead to it.
  await screen.getByRole('contentinfo').getByRole('button', 'اسأل المساعد في الموقع').tap();
  await card.getByRole('button', 'اطلبه هكذا').tap();

  await expect(drawer).toHaveCount(0);
  await expect(wishField(main, 1)).toHaveValue('الكتابة على المنتج: «ليان»\nشكل الخط: نسخ\nطريقة الكتابة: صدف');
  await expect(productButton(main, 1)).toContainText(SHOWN_PRODUCT);
  await expect(main.getByRole('img', `صورة المنتج كما تريده: ${SHOWN_PRODUCT}`)).toBeVisible();
  expect(await browser.evaluate(() => location.pathname + location.search)).toBe(`/custom-order?product=${product}`);
  expect(await pictures(browser)).toBe(0);
});

test('a guest who also asks for a person signs in from the letter until the picture has a product', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen), signIn = drawer.getByRole('link', 'سجّل الدخول');
  const question = 'بدي احكي مع موظف عن صندوق عليه اسم ليان [picture:writing:صندوق:ليان]';
  await send(drawer, question);
  const card = drawer.getByRole('region', /صورة المنتج كما تريده/);
  await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toBeVisible();
  await expect(signIn).toHaveCount(1);
  await expect(card.getByRole('link', 'سجّل الدخول')).toHaveCount(0);
  await card.getByRole('button', new RegExp(`^${BOX}`)).tap();
  await expect(card.getByRole('link', 'سجّل الدخول')).toBeVisible();
  await expect(signIn).toHaveCount(1);
  await expect(drawer.getByText(question)).toHaveCount(2);
  await expect(drawer.getByRole('link', 'اتصل بنا')).toBeVisible();
  await expect(drawer.getByRole('link', 'راسلنا على واتساب')).toBeVisible();
});

test('a guest fills the card in, signs in from it, and finds it as it was', async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, `بدي هاد مكتوب عليه محمد [picture:writing:${SHOWN_PRODUCT}:محمد]`);
  const card = drawer.getByRole('region', new RegExp(SHOWN_PRODUCT));
  await card.getByRole('textbox', NAME).fill('محمد وليان');
  await expect(card.getByRole('button', 'أرني الصورة')).toHaveCount(0);
  await expect(drawer.getByRole('link', 'سجّل الدخول')).toHaveCount(1);
  await card.getByRole('link', 'سجّل الدخول').tap();
  await signInAs(screen, 'customer');

  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/faq');
  await expect(card.getByRole('textbox', NAME)).toHaveValue('محمد وليان');
  await expect(card.getByRole('button', 'أرني الصورة')).toBeVisible();
  // The card goes on by itself: the question is not asked again, and nothing was made without a press.
  await expect(drawer.getByRole('button', 'أجب عن سؤالي الآن')).toHaveCount(0);
  expect(await pictures(browser)).toBe(0);
});

test('a product in the room: the card asks for a photo, and shows the picture', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, `كيف بيطلع بغرفتي؟ [picture:room:${SHOWN_PRODUCT}:]`);
  const card = drawer.getByRole('region', new RegExp(SHOWN_PRODUCT));
  await Promise.all([browser.waitForResponse(MAKE), card.getByRole('button', 'أضف صورة غرفتك').setInputFiles(PLACE_PHOTO)]);
  await expect(card.getByRole('img', `المنتج في غرفتك، ${SHOWN_PRODUCT}`)).toBeVisible({ timeout: 10_000 });
  await expect(drawer.getByText(CHANGE_IT)).toBeVisible();
});

test('in English and in the dark the card and the picture read well', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await app.open('/faq');
  const drawer = await openChat(screen, 'en'), card = drawer.getByRole('region', new RegExp(SHOWN_PRODUCT));
  await send(drawer, `Can you write Sara on it? [picture:writing:${SHOWN_PRODUCT}:Sara]`, 'en');
  await expect(card.getByRole('button', 'Show me the picture')).toBeVisible();
  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'the card with its questions' })).toEqual([]);
  await card.getByRole('button', 'Show me the picture').tap();
  await expect(drawer.getByText('Would you like to change something? Write it to me.')).toBeVisible({ timeout: 10_000 });
  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'the card with its picture' })).toEqual([]);
});

// What a locator cannot judge: that the card reads as a few questions about one product, with one thing to press.
test('the card of a picture is easy to understand', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, `بدي هاد مكتوب عليه محمد وسارة [picture:writing:${SHOWN_PRODUCT}:محمد وسارة]`);
  await expect(drawer.getByRole('button', 'أرني الصورة')).toBeVisible();
  await agent.assert(
    'Under the last answer of the assistant there is one light sheet. From top to bottom it holds a row with a small square picture, which can be of one plain colour, and the name of a product, a text field with a name in it, a group of three boxes that show this name in three styles of letters, a group of two boxes with words, and one wide dark button. Exactly one box of each group is marked as chosen. The words in the boxes and on the button are complete: nothing covers them and nothing cuts them off.',
    { vision: 'only', timeout: 120_000 },
  );
});
