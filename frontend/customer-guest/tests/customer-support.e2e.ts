import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { signInAs } from './support/account.ts';
import { openMenu, readIn } from './support/header.ts';
import { hearsChannel, watchChannels } from './support/live.ts';
import { expectLimitHint } from './support/order-limit-hint.ts';
import { productLink } from './support/shop.ts';
import { createStaffJar } from './support/staff-jar.mjs';
import { toasts, trouble } from './support/toast.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, '../../store-manager-dashboard/tests/fixtures/product-request.png');

const SERVER_AR = 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.', SERVER_EN = 'Something went wrong on the server. Try again shortly.';
const LONG_AR = 'الموضوع طويل جداً، اختصره ثم أعد المحاولة.', LONG_EN = 'The subject is too long. Shorten it and try again.';

/** The admin, on requests of their own, and the seeded customer `customer` as the staff see them. */
async function staffSide(app: App) {
  if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');
  const customer = credentials.user('customer'), staff = createStaffJar(app.baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const listed = await staff.request('/api/staff/support-conversations/customers');
  expect(listed.status).toBe(200);
  const { data } = await listed.json() as { data: { customers: { id: number; email: string }[] } };
  const target = data.customers.find(({ email }) => email === customer.username);
  if (!target) throw new Error(`Seeded customer ${customer.username} is not in the staff support customer list.`);
  const post = (address: string, body: unknown) => staff.request(`/api/staff/support-conversations${address}`, body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  /** Starts a conversation with the customer and gives its number. */
  const start = async (subject: string, body: string) => {
    const made = await post('', { customer_user_id: target.id, subject, body });
    expect(made.status).toBe(201);
    return Number((await made.json() as { data: { conversation: { id: number } } }).data.conversation.id);
  };
  return { customerId: target.id, post, start };
}

const main = (screen: Screen) => screen.getByRole('main');
/** The conversations of the customer, on a computer beside the one that is open. */
const conversations = (screen: Screen, name = 'محادثاتك') => main(screen).getByRole('region', name);
/** One of them, by its name. */
const row = (screen: Screen, name: string, list?: string) => conversations(screen, list).getByRole('button', new RegExp(name));
/** The messages of the open conversation, in a place of their own that is named after it. */
const letters = (screen: Screen, name: string) => main(screen).getByRole('log', name);
const attachment = 'main img[src*="/api/customers/support-conversations/"]';

/** The contrast of the words of a button with what is painted behind them. */
const contrastOf = (browser: Browser, selector: string) => browser.evaluate(async (wanted: string) => {
  // Settle a change of colour; a running loader's infinite animation cannot finish.
  document.getAnimations().filter((one) => one.effect?.getComputedTiming().endTime !== Infinity).forEach((one) => one.finish());
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const button = document.querySelector<HTMLElement>(wanted);
  if (!button) return 0;
  const clear = 'rgba(0, 0, 0, 0)', canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const light = (color: string) => {
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  let behind = clear;
  for (let at: HTMLElement | null = button; at && behind === clear; at = at.parentElement) {
    const shape = getComputedStyle(at, '::before');
    behind = shape.content !== 'none' && shape.zIndex === '-1' && shape.backgroundColor !== clear ? shape.backgroundColor : getComputedStyle(at).backgroundColor;
  }
  const [words, ground] = [light(getComputedStyle(button).color), light(behind)];
  return (Math.max(words, ground) + 0.05) / (Math.min(words, ground) + 0.05);
}, selector);

test('the buttons that lead to a message read well at rest and under the pointer, in the dark and with a theme unlike the device\'s', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  const guest = main(screen).getByRole('link', 'تسجيل الدخول'), send = main(screen).getByRole('button', 'إرسال الرسالة');
  const measure = async (button: typeof guest, selector: string) => {
    for (const [theme, device] of [['dark', 'light'], ['system', 'dark'], ['light', 'dark']] as const) {
      await browser.emulateMedia({ colorScheme: device });
      await browser.evaluate((mode) => localStorage.setItem('damascene.auth.customer.theme.v1', mode), theme);
      await browser.reload();
      await expect(button).toBeVisible({ timeout: 10_000 });
      expect(await browser.evaluate(() => document.documentElement.dataset.theme)).toBe(theme === 'light' ? 'light' : 'dark');
      await screen.getByRole('contentinfo').hover();
      expect(await contrastOf(browser, selector), `${selector} at rest, ${theme} on a ${device} device`).toBeGreaterThanOrEqual(4.5);
      await button.hover();
      expect(await contrastOf(browser, `${selector}:hover`), `${selector} under the pointer, ${theme} on a ${device} device`).toBeGreaterThanOrEqual(4.5);
    }
  };
  // A visitor can read everything here, but writes only after signing in.
  await expect(main(screen).getByText('سجّل الدخول لمراسلة فريق الدعم')).toBeVisible({ timeout: 10_000 });
  await expect(send).toHaveCount(0);
  await measure(guest, '.tk-say a.outline');

  await guest.tap();
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/contact', { timeout: 10_000 });
  await measure(send, '.tk-new button[type="submit"]');
});

test('a customer writes to the Support Team with a private photo, hears the answer at once, and a reply opens a closed conversation again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const staff = await staffSide(app);
  await watchChannels(browser);
  await browser.setViewport({ width: 1440, height: 900 });

  // Nobody has written yet: the first message stands on the page itself, and there is no list.
  await app.open('/contact');
  await expect(main(screen).getByRole('heading', 'أو اكتب لنا هنا')).toBeVisible({ timeout: 15_000 });
  await expect(main(screen).getByText('أول رسالة ترسلها تفتح محادثة مع فريق الدعم، وتجد ردودها هنا.')).toBeVisible();
  await expect(conversations(screen)).toHaveCount(0);

  // The Support Team writes first: the conversation arrives by itself and says that it is new.
  await hearsChannel(browser, 'private-customer-support-inbox.');
  const proactive = 'Proactive Live Inbox 2026';
  await staff.start(proactive, 'Hello! Proactive update from Support Team.');
  await expect(row(screen, proactive)).toContainText('رسالة واحدة لم تُقرأ', { timeout: 15_000 });
  await expect(row(screen, proactive)).toContainText('فريق الدعم: Hello! Proactive update');

  // A message of one's own: what it is about, over the customer's own records, then the two fields.
  await conversations(screen).getByRole('button', 'رسالة جديدة').tap();
  await expect(browser).toHaveURL('/contact?new');
  const title = main(screen).getByRole('heading', 'رسالة جديدة');
  await expect(title).toBeFocused();
  const topics = main(screen).getByRole('group', 'عمّ تريد أن تسألنا؟'), record = main(screen).getByLabel('أيّ واحد؟');
  const subject = main(screen).getByLabel('الموضوع'), message = main(screen).getByLabel('الرسالة'), send = main(screen).getByRole('button', 'إرسال الرسالة');
  await expect(topics.getByRole('radio', 'استفسار أو شكوى عامة')).toBeChecked();
  await expect(record).toHaveCount(0);

  // An empty message names both fields, puts the keyboard in the first, and asks the server for nothing.
  let posts = 0;
  await browser.route(/\/api\/customers\/contact-us$/, (route) => { posts += 1; return route.fallback(); });
  await send.tap();
  await expect(main(screen).getByText('هذا الحقل مطلوب.')).toHaveCount(2);
  await expect(trouble(screen, 'اكتب الموضوع والرسالة لإرسالها.')).toBeVisible();
  await expect(subject).toBeFocused();

  // «طلب» asks which one, and another topic clears the choice.
  const order = topics.getByRole('radio', 'طلب', { exact: true });
  await order.check();
  await expect(record).toBeVisible({ timeout: 10_000 });
  const orderId = await browser.evaluate(() => document.querySelector<HTMLSelectElement>('main select')!.options[1].value);
  await record.selectOption({ value: orderId });
  await topics.getByRole('radio', 'استفسار أو شكوى عامة').check();
  await expect(record).toHaveCount(0);
  await order.check();
  await expect(record).toHaveValue('');

  const name = 'Damaged walnut box 2026', words = 'Please inspect the inlaid lid photo attached.';
  await subject.fill(name);
  await message.fill(words);
  await send.tap();
  await expect(main(screen).getByText('اختر السجل الذي تسأل عنه، أو غيّر النوع إلى استفسار عام.')).toBeVisible();
  expect(posts).toBe(0);

  await record.selectOption({ value: orderId });
  await main(screen).getByLabel('ملف الصورة').setInputFiles(fixtureImagePath);
  await expect(main(screen).getByRole('button', 'إزالة الصورة')).toBeVisible();
  const [sent] = await Promise.all([browser.waitForResponse(/\/api\/customers\/contact-us$/), send.tap()]);
  expect(sent.status).toBe(201);
  const { id, linked_record: linked } = (await sent.json()).data.conversation;
  // The number that the customer knows from «طلباتي», not the one of the database.
  expect(linked).toMatchObject({ type: 'order', id: Number(orderId), reference: expect.stringMatching(/^ORD-/) });

  // The conversation opens under its name, and the photo comes from an address of the customer's own.
  await expect(browser).toHaveURL(`/contact?conversation=${id}`);
  await expect(main(screen).getByRole('status').filter({ hasText: 'أُرسلت رسالتك وفُتحت محادثة مع فريق الدعم.' })).toBeVisible({ timeout: 10_000 });
  await expect(main(screen).getByRole('heading', name)).toBeFocused();
  await expect(row(screen, name)).toContainText(new RegExp(`طلب\\P{L}*${linked.reference}`, 'u'));
  await expect(letters(screen, name).getByText(words)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate((selector) => document.querySelector<HTMLImageElement>(selector)?.naturalWidth ?? 0, attachment), { timeout: 10_000 }).toBeGreaterThan(0);
  expect(await browser.evaluate((selector) => document.querySelector<HTMLImageElement>(selector)!.src.includes('/storage/'), attachment)).toBe(false);

  // An admin takes it and answers. The customer reads the answer without a reload, from «فريق الدعم» and not from a person.
  await hearsChannel(browser, `private-support-conversations.${id}.`);
  expect((await staff.post(`/${id}/claim`, {})).ok).toBe(true);
  const answer = 'Support Team confirmed replacement box at 15:30.';
  expect((await staff.post(`/${id}/messages`, { body: answer })).status).toBe(201);
  const answered = letters(screen, name).getByRole('article').filter({ hasText: answer });
  await expect(answered).toBeVisible({ timeout: 15_000 });
  await expect(answered.getByRole('heading', 'فريق الدعم')).toBeVisible();
  expect((await staff.post(`/${id}/status`, { status: 'closed' })).status).toBe(200);

  // A reload keeps the conversation open on the page. It says that it is closed, and a reply opens it again.
  await browser.reload();
  const closed = main(screen).getByText(/، محادثة مغلقة$/), note = main(screen).getByText('هذه المحادثة مغلقة. يعيد ردّك فتحها، أو ابدأ رسالة جديدة.');
  await expect(letters(screen, name).getByText(answer)).toBeVisible({ timeout: 15_000 });
  await expect(closed).toBeVisible();
  await expect(note).toBeVisible();
  const thanks = 'Thanks, please also include gift wrapping.';
  await main(screen).getByLabel('ردّك', { exact: true }).fill(thanks);
  const [reopened] = await Promise.all([
    browser.waitForResponse(new RegExp(`/api/customers/support-conversations/${id}/messages$`)),
    main(screen).getByRole('button', 'إرسال', { exact: true }).tap(),
  ]);
  expect(reopened.status).toBe(201);
  expect((await reopened.json()).data.reopened).toBe(true);
  await expect(letters(screen, name).getByText(thanks)).toBeVisible({ timeout: 10_000 });
  await expect(closed).toHaveCount(0);
  await expect(note).toHaveCount(0);

  // On a phone, in English and in the dark, the conversation is alone on the page and leads back to the others.
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
  });
  await browser.setViewport({ width: 390, height: 844 });
  await browser.reload();
  await expect(letters(screen, name).getByRole('heading', 'Support Team')).toBeVisible({ timeout: 15_000 });
  await expect(conversations(screen, 'Your conversations')).toHaveCount(0);
  expect(await browser.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    easternDigits: /[٠-٩]/.test(document.querySelector('main')!.textContent ?? ''),
    wider: document.documentElement.scrollWidth - document.documentElement.clientWidth > 2,
  }))).toEqual({ theme: 'dark', easternDigits: false, wider: false });
  await main(screen).getByRole('button', 'Back to conversations').tap();
  await expect(row(screen, name, 'Your conversations')).toBeVisible();
  await expect(row(screen, proactive, 'Your conversations')).toBeVisible();
});

test('the menu of a phone keeps the keyboard inside, closes with Escape and with a page, and gives the keyboard back', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/contact');
  for (const english of [false, true]) {
    if (english) {
      await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
      await browser.setViewport({ width: 390, height: 844 });
      await app.open('/contact');
    }
    const button = screen.getByRole('banner').getByRole('button', english ? 'Menu' : 'القائمة'), sheet = screen.getByRole('dialog', english ? 'Menu' : 'القائمة');
    await expect(button).toBeVisible({ timeout: 10_000 });
    await expect(sheet).toHaveCount(0);

    // The sheet itself takes the keyboard, and Tab never reaches the page behind it.
    await openMenu(screen);
    await expect(sheet).toBeFocused();
    const outside: string[] = [];
    for (const key of ['Shift+Tab', ...Array<string>(30).fill('Tab')]) {
      await browser.keyboard.press(key);
      const where = await browser.evaluate(() => { const at = document.activeElement; return !at || at === document.body || at.closest('dialog') ? '' : at.outerHTML.slice(0, 80); });
      if (where) outside.push(where);
    }
    expect(outside).toEqual([]);
    await browser.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(button).toBeFocused();

    await (await openMenu(screen)).getByRole('navigation', english ? 'Site' : 'أقسام الموقع').getByRole('link', english ? 'Shop' : 'المتجر').tap();
    await expect(browser).toHaveURL('/shop');
    await expect(sheet).toHaveCount(0);

    // Opened on a phone that is then turned or widened, it still closes.
    await openMenu(screen);
    await browser.setViewport({ width: 1440, height: 900 });
    await sheet.getByRole('button', english ? 'Close' : 'إغلاق').tap();
    await expect(sheet).toHaveCount(0);
  }
});

// The page also reloads the open conversation when the reply's inbox update arrives, which hid a dead
// support.message.sent channel (#175). With every one of those requests failing, the reply can only
// appear through the conversation's own broadcast.
test('a Support Team reply reaches the open conversation through its own broadcast while every refetch is blocked', { session: 'customer' }, async ({ app, browser, screen }) => {
  const staff = await staffSide(app);
  const subject = 'Live reply channel check', opening = 'Support Team opened this thread for the live reply check.';
  const id = await staff.start(subject, opening);

  let blocked = false;
  const refused: string[] = [];
  await browser.route(/\/api\/customers\/support-conversations(?:\/\d+)?(?:\?.*)?$/, (route) => {
    if (!blocked || route.request.method !== 'GET') return route.fallback();
    refused.push(route.request.url);
    return route.fulfill({ status: 503, json: { message: 'Refetch blocked by the live reply test.' } });
  });

  await watchChannels(browser);
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await row(screen, subject).tap();
  await expect(letters(screen, subject).getByText(opening)).toBeVisible({ timeout: 10_000 });
  await hearsChannel(browser, 'private-customer-support-inbox.');
  await hearsChannel(browser, `private-support-conversations.${id}.`);

  blocked = true;
  const reply = 'Live reply delivered on the conversation channel.';
  expect((await staff.post(`/${id}/messages`, { body: reply })).status).toBe(201);
  await expect(letters(screen, subject).getByText(reply)).toBeVisible({ timeout: 10_000 });
  // The inbox update did try to load the conversations again, and that failed.
  await expect.poll(() => refused.length, { timeout: 10_000, message: 'the inbox update never tried to refetch, so the block proved nothing' }).toBeGreaterThan(0);
  await expect(browser).toHaveURL(`/contact?conversation=${id}`);
});

// #230: a staff member may start a support conversation with a photo and no text. The customer's
// list names it «صورة مرفقة», and the conversation shows the photo with no empty text above it.
test('a support conversation started with a photo alone shows the photo to the customer', { session: 'customer' }, async ({ app, browser, screen }) => {
  const staff = await staffSide(app);
  const subject = 'Photo of the engraving', form = new FormData();
  form.append('customer_user_id', String(staff.customerId));
  form.append('subject', subject);
  form.append('image', new Blob([readFileSync(fixtureImagePath)], { type: 'image/png' }), 'engraving-photo.png');
  const made = await staff.post('', form);
  expect(made.status).toBe(201);
  expect((await made.json() as { data: { message: { body: string | null } } }).data.message.body).toBeNull();

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await expect(row(screen, subject)).toContainText('فريق الدعم: صورة مرفقة', { timeout: 10_000 });
  await row(screen, subject).tap();

  const photo = letters(screen, subject).getByRole('button', 'كبّر الصورة');
  await expect(photo).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate((selector) => document.querySelector<HTMLImageElement>(selector)?.naturalWidth ?? 0, attachment)).toBeGreaterThan(0);
  await expect(letters(screen, subject).getByRole('article')).toHaveCount(1);
  await expect(browser.locator('main article p')).toHaveCount(0);
  await photo.tap();
  const viewer = screen.getByRole('dialog');
  await expect(viewer).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(photo).toBeFocused();
});

test('a product inquiry sends the primary photo and a plain contact visit starts empty', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/shop');
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    productLink(main(screen), 'Copper Tray').tap(),
  ]);
  const product = (await details.json()).data.product;
  for (let count = 1; count < product.max_quantity; count++) await main(screen).getByRole('button', 'أكثر').tap();
  await (await expectLimitHint(main(screen), `تحتاج أكثر من ${product.max_quantity}؟ تواصل معنا`)).tap();

  const subject = main(screen).getByLabel('الموضوع'), message = main(screen).getByLabel('الرسالة');
  const add = main(screen).getByRole('button', 'إرفاق صورة'), remove = main(screen).getByRole('button', 'إزالة الصورة');
  await expect(main(screen).getByText(new URL(product.images[0]).pathname.split('/').pop()!)).toBeVisible({ timeout: 10_000 });
  await expect(remove).toBeVisible();
  await expect(subject).toHaveValue('');
  await expect(message).toHaveValue('');
  const name = 'Copper Tray quantity inquiry';
  await subject.fill(name);
  await message.fill('Can I order additional trays?');
  const [sent] = await Promise.all([browser.waitForResponse('**/api/customers/contact-us'), main(screen).getByRole('button', 'إرسال الرسالة').tap()]);
  expect(sent.status).toBe(201);
  await expect(letters(screen, name).getByRole('button', 'كبّر الصورة')).toBeVisible({ timeout: 10_000 });

  await app.open('/contact');
  await conversations(screen).getByRole('button', 'رسالة جديدة').tap();
  await expect(subject).toHaveValue('');
  await expect(add).toBeVisible();
  await expect(remove).toHaveCount(0);

  // The photo is a help and no condition: without it the message can still be written.
  await browser.route('**/storage/product-images/*', (route) => route.abort());
  await app.open(`/contact?product=${product.id}`);
  await expect(add).toBeVisible({ timeout: 10_000 });
  await expect(remove).toHaveCount(0);
  await expect(main(screen).getByRole('button', 'إرسال الرسالة')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(main(screen).getByRole('alert')).toHaveCount(0);
  await expect(toasts(screen)).toHaveCount(0);
});

// #243: support requests that fail show copy in the page's language, never the server's English. What goes wrong stands
// beside what was pressed, never in a notice: over the list, under a refused field, or over the button that sends.
test('failed support requests show Arabic or English copy, never the server text', { session: 'customer' }, async ({ app, browser, screen }) => {
  let failList = true, posts = 0;
  await browser.route(/\/api\/customers\/support-conversations(?:\?.*)?$/, (route) => (
    route.request.method === 'GET' && failList ? route.fulfill({ status: 503, json: { message: 'Service Unavailable' } }) : route.fallback()
  ));
  let refuse = { status: 422, json: { message: 'Validation failed.', errors: { subject: ['The subject field must not be greater than 255 characters.'] } } as object };
  await browser.route(/\/api\/customers\/contact-us$/, (route) => { posts += 1; return route.fulfill(refuse); });

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  const list = trouble(screen, 'تعذّر تحميل محادثات الدعم');
  await expect(list).toContainText(SERVER_AR, { timeout: 10_000 });
  await expect(list.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await expect(main(screen)).not.toContainText('Service Unavailable');

  // The server takes 255 characters: a longer subject is named before it is sent.
  const subject = main(screen).getByLabel('الموضوع'), message = main(screen).getByLabel('الرسالة'), send = main(screen).getByRole('button', 'إرسال الرسالة');
  await subject.fill('S'.repeat(256));
  await message.fill('A subject longer than the server accepts.');
  await send.tap();
  await expect(main(screen).getByText(LONG_AR)).toBeVisible();
  await expect(subject).toHaveAttribute('aria-invalid', 'true');
  await expect(subject).toBeFocused();
  await expect(message).not.toHaveAttribute('aria-invalid', 'true');
  expect(posts).toBe(0);

  // And when the server refuses a subject, its words do not reach the page.
  await subject.fill('A short subject');
  await expect(main(screen).getByText(LONG_AR)).toHaveCount(0);
  await send.tap();
  await expect(main(screen).getByText(LONG_AR)).toBeVisible({ timeout: 10_000 });
  expect(posts).toBe(1);
  await expect(subject).toHaveAttribute('aria-invalid', 'true');
  await expect(main(screen)).not.toContainText(/Validation failed|must not be greater/);

  // The list loads from here on, so what follows is the only place that shows the words for a fault of the server.
  failList = false;
  refuse = { status: 500, json: { message: 'Unable to send support message right now.' } };
  await list.getByRole('button', 'إعادة المحاولة').tap();
  await expect(list).toHaveCount(0);
  await readIn(screen, 'en');
  const written = main(screen).getByLabel('Subject');
  await expect(written).toHaveValue('A short subject');
  await main(screen).getByRole('button', 'Send message').tap();
  await expect(trouble(screen, SERVER_EN)).toContainText('What you wrote is still here.', { timeout: 10_000 });
  await expect(written).toHaveValue('A short subject');
  await expect(written).not.toHaveAttribute('aria-invalid', 'true');
  await expect(toasts(screen)).toHaveCount(0);
  await expect(screen.getByText('Unable to send support message')).toHaveCount(0);
});

// #125: on a phone the form stood in another place once the conversations had come, and took away the photo field that was in use.
test('on a phone the form of a new message comes once, in its place, so a photo chosen at once stays', { session: 'customer' }, async ({ app, browser, screen }) => {
  const list = Promise.withResolvers<void>();
  const said = { id: 1, conversation_id: 92431, sender_role: 'customer', body: 'Earlier', attachments: [], created_at: '2026-12-12T10:00:00Z' };
  await browser.route(/\/api\/customers\/support-conversations$/, async (route) => {
    await list.promise;
    await route.fulfill({ json: { data: { conversations: [{ id: 92431, subject: 'Earlier', status: 'open', unread_count: 0, last_message_at: said.created_at, linked_record: null, last_message: said }], total_unread_count: 0 } } });
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/contact?new');
  try {
    await expect(main(screen).getByText('جارٍ تحميل المحادثات')).toHaveCount(1, { timeout: 10_000 });
    await expect(main(screen).getByLabel('الموضوع')).toHaveCount(0);
  } finally { list.resolve(); }
  await main(screen).getByLabel('ملف الصورة').setInputFiles(fixtureImagePath);
  await expect(main(screen).getByRole('button', 'إزالة الصورة')).toBeVisible();
  await expect(main(screen).getByRole('button', 'العودة إلى المحادثات')).toBeVisible();
});

// #179: a message shown before the language is switched used to stay in the old language.
test('the messages of the contact page follow a language switch', { session: 'customer' }, async ({ app, browser, screen }) => {
  let asked = 0;
  await browser.route(/\/api\/customers\/support-conversations(?:\/linkables)?$/, (route) => {
    asked += 1;
    return route.fulfill({ status: 503, json: { message: 'Service Unavailable' } });
  });
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await expect(trouble(screen, 'تعذّر تحميل محادثات الدعم')).toContainText(SERVER_AR, { timeout: 10_000 });
  await main(screen).getByLabel('ملف الصورة').setInputFiles('tests/support/toast.ts');
  await main(screen).getByRole('button', 'إرسال الرسالة').tap();
  await expect(main(screen).getByText('هذا الحقل مطلوب.')).toHaveCount(2);
  await expect(main(screen).getByText('اكتب الموضوع والرسالة لإرسالها.')).toBeVisible();
  await expect(main(screen).getByText('يُقبل JPG أو PNG أو WebP فقط.')).toBeVisible();

  const before = asked;
  await readIn(screen, 'en');
  await expect(trouble(screen, 'Could not load your support conversations')).toContainText(SERVER_EN);
  await expect(main(screen).getByText('This field is required.')).toHaveCount(2);
  await expect(main(screen).getByText('Write a subject and a message to send it.')).toBeVisible();
  await expect(main(screen).getByText('Only JPG, PNG or WebP photos are accepted.')).toBeVisible();
  await expect(main(screen)).not.toContainText(/حدث خطأ|هذا الحقل|يُقبل/);
  // Only the words change: nothing is asked from the server again.
  expect(asked).toBe(before);

  // A refused field follows the switch too.
  await main(screen).getByRole('button', 'Remove the photo').tap();
  await main(screen).getByLabel('Subject').fill('S'.repeat(256));
  await main(screen).getByLabel('Message', { exact: true }).fill('A subject longer than the server accepts.');
  await main(screen).getByRole('button', 'Send message').tap();
  await expect(main(screen).getByText(LONG_EN)).toBeVisible({ timeout: 10_000 });
  await readIn(screen, 'ar');
  await expect(main(screen).getByText(LONG_AR)).toBeVisible();
});

test('a conversation that fails to load offers a retry, a refused or failed reply is named at its box, and a failed refresh keeps what is on the page', { session: 'customer' }, async ({ app, browser, screen }) => {
  const name = 'Round 2 stub conversation', words = 'Thread message 92430';
  const asked = { id: 1, conversation_id: 92430, sender_role: 'customer', body: words, attachments: [], created_at: '2026-12-12T10:00:00Z' };
  const conversation = { id: 92430, subject: name, status: 'open', unread_count: 0, last_message_at: asked.created_at, linked_record: null, last_message: asked };
  let failThread = true, failList = false;
  await browser.route(/\/api\/customers\/support-conversations(?:\?.*)?$/, (route) => {
    if (route.request.method !== 'GET') return route.fallback();
    return failList
      ? route.fulfill({ status: 503, json: { message: 'Unable to load support conversations.' } })
      : route.fulfill({ status: 200, json: { data: { conversations: [conversation], total_unread_count: 0 } } });
  });
  await browser.route(/\/api\/customers\/support-conversations\/92430$/, (route) => (failThread
    ? route.fulfill({ status: 500, json: { message: 'Unable to load support conversation.' } })
    : route.fulfill({ status: 200, json: { data: { conversation, messages: [asked] } } })));
  const answers = [
    { status: 422, json: { message: 'The body field must not be greater than 5000 characters.', errors: { body: ['The body field must not be greater than 5000 characters.'] } } },
    { status: 500, json: { message: 'Unable to send reply.' } },
  ];
  await browser.route(/\/api\/customers\/support-conversations\/92430\/messages$/, (route) => route.fulfill(answers.shift()!));

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await row(screen, name).tap();
  const thread = letters(screen, name), failed = thread.getByRole('alert').filter({ hasText: 'تعذّر تحميل المحادثة' });
  await expect(failed).toContainText(SERVER_AR, { timeout: 10_000 });
  await expect(main(screen)).not.toContainText('Unable to load support conversation');

  failThread = false;
  await failed.getByRole('button', 'إعادة المحاولة').tap();
  await expect(thread.getByText(words)).toBeVisible({ timeout: 10_000 });
  await expect(failed).toHaveCount(0);

  const box = main(screen).getByLabel('ردّك', { exact: true }), typed = 'A reply that will not send';
  await box.fill(typed);
  await main(screen).getByRole('button', 'إرسال', { exact: true }).tap();
  await expect(trouble(screen, 'الرد طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expect(screen.getByText('must not be greater than')).toHaveCount(0);

  await main(screen).getByRole('button', 'إرسال', { exact: true }).tap();
  await expect(trouble(screen, SERVER_AR)).toContainText('ما كتبته ما زال هنا.', { timeout: 10_000 });
  await expect(box).toHaveValue(typed);
  await expect(box).not.toHaveAttribute('aria-invalid', 'true');
  await expect(main(screen).getByRole('button', 'أعد الإرسال')).toBeVisible();
  await expect(screen.getByText('Unable to send reply')).toHaveCount(0);
  await expect(toasts(screen)).toHaveCount(0);

  // Coming back to the tab asks for the list and the open conversation again; both now fail, in either language.
  const comeBack = () => browser.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  for (const [listFailed, threadFailed] of [['تعذّر تحميل محادثات الدعم', 'تعذّر تحميل المحادثة'], ['Could not load your support conversations', 'Could not load the conversation']]) {
    failList = true;
    failThread = true;
    await comeBack();
    await expect(trouble(screen, listFailed)).toBeVisible({ timeout: 10_000 });
    await expect(trouble(screen, threadFailed)).toBeVisible({ timeout: 10_000 });
    await expect(main(screen).getByRole('button', new RegExp(name))).toBeVisible();
    await expect(thread.getByText(words)).toBeVisible();
    await expect(main(screen)).not.toContainText(/Unable to load support conversation/);

    failList = false;
    failThread = false;
    await comeBack();
    await expect(trouble(screen, listFailed)).toHaveCount(0);
    await expect(trouble(screen, threadFailed)).toHaveCount(0);
    if (listFailed.startsWith('تعذّر')) await readIn(screen, 'en');
  }
});
