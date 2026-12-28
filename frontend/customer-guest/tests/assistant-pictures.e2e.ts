import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Picture } from '../src/picture/types.ts';
import { signInAs } from './support/account.ts';
import { openChat, send, usePreferences } from './support/assistant.ts';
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
