import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { signInAs } from './support/account.ts';
import { openChat, send, usePreferences } from './support/assistant.ts';
import { goToGoogle, pickGoogleAccount } from './support/google.ts';
import { accountButton, fromAccount, guestButton } from './support/header.ts';
import { pageLook } from './support/looks.ts';
import { signInToOrders } from './support/orders.ts';
import { productLink } from './support/shop.ts';

// What the assistant shows of a customer's own orders, and the message that it prepares for the store's team (#199): the
// window, the real /api/customers/chat with its sentences, and the chatbot stand-in in place of the models.
// return-window@example.com has two orders that arrived, the newest with a Ramadan Candle Set (E2EReturnWindowSeeder).

const PHONE = { width: 390, height: 844 };
const BROKEN = 'تذكرت انو من فترة اشتريت من عندكم صندوق ووصلني مكسور شو فينا نعمل بهل خصوص';

async function boxes(app: App, browser: Browser, screen: Screen, size = PHONE) {
  await browser.setViewport(size);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/login');
  await signInAs(screen, 'assistantOrders');
  await expect(browser).toHaveURL('/account');
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, BROKEN);
  await expect(drawer.getByRole('button', /صندوق/)).toHaveCount(3);
  return drawer;
}

for (const size of [PHONE, { width: 1440, height: 960 }]) {
  test(`the customer chooses a box on a ${size.width}px screen, goes back and keeps the choice`, async ({ app, browser, screen }) => {
    let drawer = await boxes(app, browser, screen, size);
    await expect(drawer.getByText('يؤسفني أن المنتج لم يصلك سليماً. أيّ منتج تقصد؟')).toBeVisible();
    await expect(drawer.getByRole('link', 'اتصل بنا')).toHaveAttribute('href', /^tel:/);
    await expect(drawer.getByRole('link', 'راسلنا على واتساب')).toHaveAttribute('href', /^https:\/\/wa\.me/);
    await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toHaveCount(0);
    await expect.poll(() => browser.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('#assistant button.as-order img')].filter((image) => image.naturalWidth).length)).toBe(3);
    expect(await browser.evaluate(() => [...document.querySelectorAll('#assistant, .as-thread, .as-products')].every((el) => el.scrollWidth <= el.clientWidth))).toBe(true);
    await app.screenshot(`boxes-${size.width}`);
    const second = drawer.getByRole('button', /مثمّن/);
    await second.tap();
    await expect(drawer.getByText(/كتبتُ لك رسالة جاهزة/)).toBeVisible();
    await expect(drawer.getByRole('link', /مثمّن/)).toBeVisible();
    await app.screenshot(`chosen-${size.width}`);
    await drawer.getByRole('button', 'العودة إلى الخيارات').tap();
    await drawer.getByRole('button', 'ليس أياً منها').tap();
    await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toBeVisible();
    expect(await rowsOf(browser)).toEqual([]);
    await drawer.getByRole('button', 'العودة إلى الخيارات').tap();
    await drawer.getByRole('button', /الأبيض/).press('Tab');
    await expect(second).toBeFocused();
    expect(await browser.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).not.toBe('none');
    await second.press('Enter');
    await expect(drawer.getByRole('button', 'العودة إلى الخيارات')).toBeFocused();
    await expect(drawer.getByRole('link', /مثمّن/)).toBeVisible();
    expect(await questions(browser)).toBe(1);
    const [{ address }] = await rowsOf(browser);
    await browser.reload();
    drawer = await openChat(screen);
    await expect(drawer.getByRole('link', /مثمّن/)).toBeVisible();
    expect(await questions(browser)).toBe(0);
    await drawer.getByRole('button', 'راجع الرسالة وأرسلها').tap();
    const main = screen.getByRole('main');
    await expect(main.getByLabel('الموضوع')).toHaveValue('منتج وصل متضرراً: صندوق موزاييك مثمّن');
    await expect(main.getByLabel('الرسالة')).toHaveValue(BROKEN);
    await expect(main.getByLabel('أيّ واحد؟')).toHaveValue(address.replace('/orders/', ''));
  });
}

test('a typed choice keeps the complaint in the contact form', async ({ app, browser, screen }) => {
  const drawer = await boxes(app, browser, screen);
  await send(drawer, 'التاني');
  await expect(drawer.getByRole('link', /مثمّن/)).toBeVisible();
  await drawer.getByRole('button', 'راجع الرسالة وأرسلها').tap();
  await expect(screen.getByRole('main').getByLabel('الرسالة')).toHaveValue(BROKEN);
});

test('the choice of received boxes reads clearly', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await boxes(app, browser, screen);
  await agent.assert('The assistant’s choice rows are easy to tell apart. The text is legible, with no overlap or clipping. The seeded pictures can be plain coloured squares.', { vision: 'only', timeout: 120_000 });
});
const kept = (browser: Browser) => browser.evaluate(() => localStorage.getItem('damascene.chatbot.transcript') ?? '');

/** How many questions went out since the page was loaded. Each one costs a call of the model. */
const questions = (browser: Browser) => browser.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => name.endsWith('/chat')).length);

/** The orders of all answers, as they stand in the window. */
const rowsOf = (browser: Browser) => browser.evaluate(() => [...document.querySelectorAll('#assistant a.as-order')].map((row) => ({
  address: row.getAttribute('href') ?? '',
  name: row.querySelector('span > bdi')?.textContent ?? '',
  place: row.querySelector('b')?.textContent ?? '',
  number: row.querySelector('small > bdi')?.textContent ?? '',
})));

async function asCustomer(app: App, browser: Browser, screen: Screen) {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await signInToOrders(app, screen, 'returnWindow');
  return openChat(screen);
}

test('a customer asks about their orders, and a press opens the order', async ({ app, browser, screen }) => {
  let drawer = await asCustomer(app, browser, screen);
  await send(drawer, 'شو صار بطلباتي؟ [orders:1,2:stage]');

  await expect(drawer.getByText('هذه طلباتك كما هي الآن في المتجر.')).toBeVisible();
  await expect.poll(async () => (await rowsOf(browser)).map(({ name }) => name)).toEqual(['Ramadan Candle Set', 'Wall Hanging']);
  const rows = await rowsOf(browser);
  for (const row of rows) {
    expect(row.place).toMatch(/^وصلك يوم \d+ \S+/);
    expect(row.number).toMatch(/^ORD-\d{8}-\d{4}$/);
    expect(row.address).toMatch(/^\/orders\/\d+$/);
  }
  // The browser keeps which orders were meant, and nothing of what is in them.
  expect(await kept(browser)).not.toContain('ORD-');

  await drawer.getByRole('link', new RegExp(rows[1].number)).tap();
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe(rows[1].address);
  await expect(drawer).toHaveCount(0);
  await expect(screen.getByRole('main').getByText(rows[1].number).first()).toBeVisible();

  // On its own page the same row closes the window: what it leads to stands behind it.
  drawer = await openChat(screen);
  await expect.poll(async () => (await rowsOf(browser)).length).toBe(2);
  await drawer.getByRole('link', new RegExp(rows[1].number)).tap();
  await expect(drawer).toHaveCount(0);
});

test('something arrived broken: the customer checks the message to the team, and only they can send it', async ({ app, browser, screen }) => {
  const drawer = await asCustomer(app, browser, screen);
  await send(drawer, 'وصلتني الشمعة مكسورة [person:damaged] [orders:1:other]');

  await expect(drawer.getByText('يؤسفني أن المنتج لم يصلك سليماً. كتبتُ لك رسالة جاهزة للفريق، اقرأها وأضف صورة ثم أرسلها.')).toBeVisible();
  await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toBeVisible();
  await expect.poll(async () => (await rowsOf(browser)).map(({ name }) => name)).toEqual(['Ramadan Candle Set']);
  await expect(drawer.getByRole('link', 'اتصل بنا')).toHaveAttribute('href', /^tel:\+963/);
  await expect(drawer.getByRole('link', 'راسلنا على واتساب')).toHaveAttribute('href', /^https:\/\/wa\.me\/963/);
  const [{ address }] = await rowsOf(browser);

  await drawer.getByRole('button', 'راجع الرسالة وأرسلها').tap();
  const main = screen.getByRole('main');
  await expect(main.getByText(/جهّز المساعد هذه الرسالة من كلامك\. راجعها ثم أرسلها\./)).toBeVisible();
  // What the customer wrote, with the words that steer the stand-in, and none of what the model wrote.
  await expect(main.getByLabel('الرسالة')).toHaveValue('وصلتني الشمعة مكسورة [person:damaged] [orders:1:other]');
  await expect(main.getByRole('radio', 'طلب', { exact: true })).toBeChecked();
  await expect(main.getByLabel('أيّ واحد؟')).toHaveValue(address.replace('/orders/', ''));
  // Nothing has gone to the store.
  expect(await browser.evaluate(async () => ((await (await fetch('/api/customers/support-conversations')).json()).data.conversations as unknown[]).length)).toBe(0);
});

test('a guest signs in from the answer, and finds the prepared message where it was', async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  let drawer = await openChat(screen);
  await send(drawer, 'وين صار طلبي؟ [orders:1:stage]');
  await expect(drawer.getByText('لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.')).toBeVisible();
  await expect(drawer.getByRole('link', 'سجّل الدخول')).toHaveCount(1);
  await send(drawer, 'بدي احكي مع موظف [person:asked]');
  await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toBeVisible();
  await expect(drawer.getByRole('button', 'راجع الرسالة وأرسلها')).toHaveCount(0);

  await drawer.getByRole('link', 'سجّل الدخول').last().tap();
  await signInAs(screen, 'returnWindow');
  // Back on the page they were on, with the conversation open. The first question has a newer one after it.
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/faq');
  drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await expect(drawer.getByRole('button', 'راجع الرسالة وأرسلها')).toBeVisible();
  await expect(drawer.getByRole('link', 'سجّل الدخول')).toHaveCount(0);
  await expect(drawer.getByRole('button', 'أجب عن سؤالي الآن')).toHaveCount(0);
  await drawer.getByRole('button', 'راجع الرسالة وأرسلها').tap();
  await expect(screen.getByRole('main').getByLabel('الرسالة')).toHaveValue('بدي احكي مع موظف [person:asked]');
});

test('a guest who asked about an order signs in, and one press brings the answer in its place', async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  let drawer = await openChat(screen);
  await send(drawer, 'وين صار طلبي؟ [orders:1:stage]');
  await drawer.getByRole('link', 'سجّل الدخول').tap();
  await signInAs(screen, 'returnWindow');

  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/faq');
  drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await expect(drawer.getByText('سجّلت دخولك')).toBeVisible();
  await expect(drawer.getByRole('button', 'أجب عن سؤالي الآن')).toBeVisible();
  // Loading the page again asks nothing, and the button waits in the conversation.
  await browser.reload();
  drawer = await openChat(screen);
  await expect(drawer.getByRole('button', 'أجب عن سؤالي الآن')).toBeVisible();
  expect(await questions(browser)).toBe(0);

  await drawer.getByRole('button', 'أجب عن سؤالي الآن').tap();
  await expect.poll(async () => (await rowsOf(browser)).length).toBe(1);
  expect(await questions(browser)).toBe(1);
  await expect(drawer.getByText('لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.')).toHaveCount(0);
  await expect(drawer.getByText('سجّلت دخولك')).toHaveCount(0);
  await expect(drawer.getByText(/وين صار طلبي؟/)).toHaveCount(1);
});

test('a question that meets a 401 goes on as a guest and the same customer gets the conversation back', async ({ app, browser, screen }) => {
  let drawer = await asCustomer(app, browser, screen);
  await send(drawer, 'شو صار بطلباتي؟ [orders:1:stage]');
  await expect.poll(async () => (await rowsOf(browser)).length).toBe(1);
  await browser.clearCookies();
  const signed = browser.waitForResponse('**/api/customers/chat');
  await send(drawer, 'ووين صار رقم 31؟ [orders:1:stage]');
  expect((await signed).status).toBe(401);
  await expect(drawer.getByText('لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.')).toBeVisible();
  await expect(drawer.getByText(/رقم 31/)).toBeVisible();
  await expect(drawer.getByText(/شو صار بطلباتي/)).toHaveCount(0);
  await drawer.getByRole('link', 'سجّل الدخول').tap();
  await signInAs(screen, 'returnWindow');
  drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await expect.poll(async () => (await rowsOf(browser)).length).toBe(1);
  await expect(drawer.getByText(/شو صار بطلباتي/)).toHaveCount(1);
  await expect(drawer.getByText(/رقم 31/)).toHaveCount(1);
});

test('a tab that learns of the new customer late keeps their conversation and owner mark', async ({ app, browser, screen }) => {
  const drawer = await asCustomer(app, browser, screen);
  await send(drawer, 'وصلتني الشمعة مكسورة [person:damaged] [orders:1:other]');
  await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toBeVisible();
  await expect.poll(() => kept(browser)).toContain('person');
  await drawer.getByLabel('اكتب سؤالك').fill('مسودة خاصة');
  // The other tab has already saved a question by the time this one asks who is signed in.
  const owner = await browser.evaluate(() => Number(localStorage.getItem('damascene.chatbot.owner')) + 1);
  await browser.route('**/api/customers/me', async (route) => {
    const data = (await (await route.fetch()).json() as { data: { user: { id: number } } }).data;
    await route.fulfill({ json: { data: { ...data, user: { ...data.user, id: owner } } } });
  });
  await browser.evaluate((owner) => {
    localStorage.setItem('damascene.chatbot.owner', String(owner));
    localStorage.setItem('damascene.chatbot.transcript', JSON.stringify([{ owner, id: 'next', role: 'user', content: 'سؤال جديد', createdAt: Date.now(), error: null }]));
    window.dispatchEvent(new Event('focus'));
  }, owner);
  await expect(drawer.getByLabel('اكتب سؤالك')).toHaveValue('');
  await expect(drawer.getByText('سؤال جديد')).toBeVisible();
  await expect(drawer.getByText(/وصلتني الشمعة/)).toHaveCount(0);
  await expect(drawer.getByRole('heading', 'رسالتك إلى الفريق')).toHaveCount(0);
  expect(await rowsOf(browser)).toEqual([]);
  expect(await browser.evaluate(() => localStorage.getItem('damascene.chatbot.owner'))).toBe(String(owner));
  expect(JSON.parse(await kept(browser))).toMatchObject([{ owner, content: 'سؤال جديد' }]);
});

test('signing out removes the conversation, the unsent draft and both owner marks', async ({ app, browser, screen }) => {
  await signInToOrders(app, screen, 'returnWindow');
  await expect(accountButton(screen)).toBeVisible();
  const drawer = await openChat(screen);
  await send(drawer, 'شو صار بطلباتي؟ [orders:1:stage]');
  await expect.poll(() => kept(browser)).toContain('شو صار بطلباتي');
  const field = drawer.getByLabel('اكتب سؤالك');
  await field.fill('مسودة خاصة');
  await field.press('Escape');
  await fromAccount(screen, 'تسجيل الخروج');
  await expect(guestButton(screen)).toBeVisible();
  expect(await kept(browser)).toBe('[]');
  expect(await browser.evaluate(() => [
    sessionStorage.getItem('damascene.chatbot.draft'), sessionStorage.getItem('damascene.chatbot.owner'), localStorage.getItem('damascene.chatbot.owner'),
  ])).toEqual([null, null, null]);
});

test('another customer who signs in after an ended session finds nothing of the one before', async ({ app, browser, screen }) => {
  let drawer = await asCustomer(app, browser, screen);
  await send(drawer, 'شو صار بطلباتي؟ [orders:1:stage]');
  await expect.poll(async () => (await rowsOf(browser)).length).toBe(1);
  await browser.clearCookies({ name: 'damascene_customer_session' });
  // The session is over, and the question that follows is answered as that of a guest.
  await send(drawer, 'ووين صار رقم 31؟ [orders:1:stage]');
  await expect(drawer.getByText('لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.')).toBeVisible();
  await drawer.getByLabel('اكتب سؤالك').fill('وكمان بدي');
  await drawer.getByRole('link', 'سجّل الدخول').tap();
  await signInAs(screen, 'customer');

  await expect.poll(() => browser.evaluate(() => location.pathname)).not.toBe('/login');
  drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('سجّلت دخولك')).toHaveCount(0);
  await expect(drawer.getByText(/رقم 31|شو صار بطلباتي/)).toHaveCount(0);
  await expect(drawer.getByLabel('اكتب سؤالك')).toHaveValue('');
  expect(await kept(browser)).toBe('[]');
});

test('who signs in with Google comes back to the open conversation too', async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  let drawer = await openChat(screen);
  await send(drawer, 'وين صار طلبي؟ [orders:1:stage]');
  await drawer.getByRole('link', 'سجّل الدخول').tap();
  await goToGoogle(screen);
  await pickGoogleAccount(screen, 'customer1@example.com');

  await expect.poll(() => browser.evaluate(() => location.pathname), { timeout: 10_000 }).toBe('/faq');
  drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await expect(drawer.getByRole('button', 'أجب عن سؤالي الآن')).toBeVisible();
});

test('the orders and the message read well in English on a phone in the dark', async ({ app, browser, screen }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await app.open('/login');
  const main = screen.getByRole('main');
  await main.getByLabel('Email address').fill('return-window@example.com');
  await main.getByLabel('Password').fill('password123');
  await main.getByRole('button', 'Sign in').tap();
  await expect(main.getByRole('heading', 'Sign in', { level: 1 })).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe('/account');
  const drawer = await openChat(screen, 'en');
  await send(drawer, 'My order [person:refund]', 'en');
  await expect(drawer.getByRole('button', /ORD-/)).toHaveCount(2);
  await expect(drawer.getByRole('button', 'None of these')).toBeVisible();
  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'the choice' })).toEqual([]);
  await drawer.getByRole('button', /Wall Hanging/).tap();
  await expect(drawer.getByRole('link', /Wall Hanging/)).toBeVisible();
  await drawer.getByRole('button', 'Back to choices').tap();
  await send(drawer, 'The candle arrived broken [person:damaged] [orders:1:other]', 'en');
  await expect(drawer.getByRole('button', 'Check the message and send it')).toBeVisible();
  await expect(drawer.getByRole('link', /Ramadan Candle Set/).getByText(/^It arrived on \d+ \w+/)).toBeVisible();

  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'the assistant' })).toEqual([]);
  await drawer.getByRole('button', 'None of these').tap();
  await drawer.getByRole('button', 'Check the message and send it').first().tap();
  await expect(browser).toHaveURL('/contact?new');
  await expect(main.getByLabel('Message', { exact: true })).toHaveValue('My order [person:refund]');
});

test('a product question opens with its photo and the customer can send just their words', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/login');
  await signInAs(screen, 'delivery');
  await expect(browser).toHaveURL('/account');
  await app.open('/shop');
  const main = screen.getByRole('main');
  const [details] = await Promise.all([browser.waitForResponse('**/api/customers/products/details'), productLink(main, 'Copper Tray').tap()]);
  const product = (await details.json()).data.product;
  const drawer = await openChat(screen), question = 'بدي احكي مع موظف عن هالصينية [person:asked]';
  await send(drawer, question);
  await drawer.getByRole('button', 'راجع الرسالة وأرسلها').tap();
  await expect(main.getByLabel('الرسالة')).toHaveValue(question);
  await expect(main.getByText(new URL(product.images[0]).pathname.split('/').pop()!)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.querySelector<HTMLImageElement>('main .tk-mine img')?.naturalWidth ?? 0)).toBeGreaterThan(0);
  await main.getByRole('button', 'إزالة الصورة').tap();
  await expect(main.getByRole('button', 'إرفاق صورة')).toBeVisible();
  const [sent] = await Promise.all([browser.waitForResponse('**/api/customers/contact-us'), main.getByRole('button', 'إرسال الرسالة').tap()]);
  expect(sent.status).toBe(201);
  const log = main.getByRole('log', 'رسالة إلى الفريق');
  await expect(log.getByText(question)).toBeVisible();
  await expect(log.getByRole('button', 'كبّر الصورة')).toHaveCount(0);
});

// What a locator cannot judge: that the card reads as one message about one order, with one thing to press.
test('the prepared message is easy to understand', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const drawer = await asCustomer(app, browser, screen);
  await send(drawer, 'وصلتني الشمعة مكسورة [person:damaged] [orders:1:other]');
  await expect(drawer.getByRole('button', 'راجع الرسالة وأرسلها')).toBeVisible();
  await agent.assert(
    'Under the last answer of the assistant there is one light sheet. At its top is a row of an order, with a name, where the order is and its number. Below it stands the text of a message, then one wide dark button, and under the button two underlined links. All of these words are complete: nothing covers them and nothing cuts them off.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('what to press after signing in is easy to see', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport(PHONE);
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, 'وين صار طلبي؟ [orders:1:stage]');
  await drawer.getByRole('link', 'سجّل الدخول').tap();
  await signInAs(screen, 'returnWindow');
  await expect(screen.getByRole('button', 'أجب عن سؤالي الآن')).toBeVisible();
  await agent.assert(
    'The chat holds a dark bubble with a question, and under it a light bubble with a small flower beside it. Under the light bubble stands one short line of plain text without a bubble, and below that line one wide dark button with light words on it. The words of the line and the words of the button are complete: nothing covers them and nothing cuts them off.',
    { vision: 'only', timeout: 120_000 },
  );
});
