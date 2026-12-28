import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';
import { openRequest, requestCard, requestDialog, requestPanel, requestRows } from '../../tests/support/requestsPage.mjs';
import { discardTyped } from '../../tests/support/unsavedText.mjs';
import { signInCustomer } from './support/customerApi.ts';
import { staffXsrfToken } from './support/staffSignIn';

// #245, prototype round 4: the board answers «whose turn is it?». A request moves through
// «بانتظارنا» → «بانتظار العميل» → «قيد التنفيذ» → the log, one button per card, and each
// button does what it says: «أرسل السعر للعميل» sends the price in the customer's
// conversation, «العميل وافق» accepts at that price, «تم الشحن», then «تم التسليم» records
// the amount received. Reject, close and cancel are in the request's own panel. Every change is
// saved on the server, so it is still there after F5. Each test sends its own order through
// the customer API, so the rows seeded for other suites stay as they are.

const CUSTOMER_PASSWORD = process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123';

// One customer sign-in for the whole file: the login limiter counts every sign-in.
let session: ReturnType<typeof signInCustomer> | undefined;
const customerSession = (baseUrl: string) => (session ??= signInCustomer(baseUrl, credentials.user('customer').username, CUSTOMER_PASSWORD));

async function openIn(language: 'ar' | 'en', { app, browser }, path = '/special-requests', width = 1440) {
  await browser.setViewport({ width, height: 900 });
  await app.open(`/?special-request-stages=${language}`);
  await browser.evaluate((chosen: string) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  }, language);
  await app.open(path);
}

/** Sends a custom order with one «أخرى» line described by `description`; returns its id. */
async function sendCustomOrder(baseUrl: string, description: string) {
  const customerApi = await customerSession(baseUrl);
  const body = new FormData();
  body.set('type', 'custom');
  body.set('lines[0][quantity]', '2');
  body.set('lines[0][description]', description);
  body.set('budget', '400');
  const response = await customerApi('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

/** The request as the admin API answers it now. */
async function onServer(browser, id: number) {
  return browser.evaluate(async (requestId: number) => {
    const response = await fetch(`/api/admin/special-requests/${requestId}`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.request;
  }, id);
}

/** A stage change made behind the page's back, as another admin tab would. */
async function moveOnServer(browser, id: number, action: string, body: Record<string, unknown> = {}) {
  const status = await browser.evaluate(async ([requestId, path, payload, token]: [number, string, Record<string, unknown>, string]) => {
    const response = await fetch(`/api/admin/special-requests/${requestId}/${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify(payload),
    });
    return response.status;
  }, [id, action, body, await staffXsrfToken(browser)]);
  expect(status).toBe(200);
}

// A field's label also holds its hint (and any error), so labels match from the start.
const uniqueText = (label: string) => `${label} ${Date.now()}-${Math.round(Math.random() * 1e6)}`;

test('a request goes from «بانتظارنا» to the log, one button each, and every label does what it says', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const description = uniqueText('A carved walnut jewellery box');
  const id = await sendCustomOrder(app.baseUrl, description);
  await openIn('ar', { app, browser });
  const main = screen.getByRole('main');
  const lane = (name: string) => main.getByRole('region', name);
  const card = (name: string) => lane(name).getByRole('article').filter({ hasText: description });
  const dialog = requestDialog(screen);

  // «بانتظارنا»: a new request, badged «جديد».
  await expect(card('بانتظارنا')).toBeVisible({ timeout: 15_000 });
  await expect(card('بانتظارنا')).toContainText('جديد');

  // «أرسل السعر للعميل» asks for the price and fills the message with it.
  await card('بانتظارنا').getByRole('button', 'أرسل السعر للعميل').tap();
  await expect(dialog.getByRole('heading', 'أرسل السعر للعميل')).toBeVisible();
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await expect(dialog.getByRole('alert')).toHaveText('أدخل السعر، رقماً أكبر من صفر بمنزلتين عشريتين كحد أقصى.');
  await dialog.getByLabel(/^السعر \(\$\)/).fill('450');
  const message = dialog.getByLabel(/^الرسالة إلى العميل/);
  await expect(message).toHaveValue(new RegExp(`طلبك المخصص #${id}: \\$450`));
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  // The card moved to «بانتظار العميل», with the price it is waiting on, and said so.
  await expect(card('بانتظار العميل')).toContainText('$450', { timeout: 15_000 });
  await expect(card('بانتظارنا')).toHaveCount(0);
  await expect(screen.getByRole('alert').filter({ hasText: 'بانتظار العميل' }).first()).toBeVisible();
  const quoted = await onServer(browser, id);
  expect(quoted.status).toBe('awaiting_customer');
  expect(quoted.quote.price).toBe(450);

  // The price reached the customer's conversation about this request, seen from their side.
  const customerApi = await customerSession(app.baseUrl);
  const talk = await (await customerApi(`/api/customers/support-conversations/${quoted.support_conversation.id}`)).json();
  expect(talk.data.messages.map((m: { body: string }) => m.body).join('\n')).toContain(`طلبك المخصص #${id}: $450`);

  await browser.reload();
  await expect(card('بانتظار العميل')).toBeVisible({ timeout: 15_000 });

  // «العميل وافق» starts from the price sent; the card moves to «قيد التنفيذ» on the same screen.
  await card('بانتظار العميل').getByRole('button', 'العميل وافق').tap();
  await expect(dialog.getByRole('heading', 'العميل وافق على السعر')).toBeVisible();
  await expect(dialog.getByLabel(/^السعر المتفق عليه \(\$\)/)).toHaveValue('450');
  await dialog.getByRole('button', 'تأكيد: العميل وافق').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(card('قيد التنفيذ')).toContainText('قيد التجهيز', { timeout: 15_000 });
  await expect(card('بانتظار العميل')).toHaveCount(0);
  await expect(screen.getByRole('alert').filter({ hasText: 'قيد التنفيذ' }).first()).toBeVisible();
  expect((await onServer(browser, id)).agreed_price).toBe(450);

  // «تم الشحن», then «تم التسليم», which asks for the amount received.
  await expect(card('قيد التنفيذ').getByRole('button', 'تم التسليم')).toHaveCount(0);
  await card('قيد التنفيذ').getByRole('button', 'تم الشحن').tap();
  await expect(dialog.getByRole('heading', 'شحن الطلب')).toBeVisible();
  // The question says what the customer sees and that it cannot be taken back.
  await expect(dialog).toContainText('يرى العميل «في الطريق إليك» في «طلباتي»، ولا تصله رسالة بذلك.');
  await expect(dialog).toContainText('لا يعود الطلب بعدها إلى «قيد التجهيز»');
  // Cancelling leaves the request as it was.
  await dialog.getByRole('button', 'إلغاء').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(card('قيد التنفيذ')).toContainText('قيد التجهيز');
  expect((await onServer(browser, id)).status).toBe('processing');
  // Pressing twice saves once.
  const moves = await browser.evaluate(() => {
    const original = window.fetch;
    const sent: string[] = [];
    Object.assign(window, { sentMoves: sent });
    window.fetch = (...args: Parameters<typeof fetch>) => {
      const url = String(args[0] instanceof Request ? args[0].url : args[0]);
      if (url.includes('/advance')) sent.push(url);
      return original(...args);
    };
    return sent.length;
  });
  expect(moves).toBe(0);
  await card('قيد التنفيذ').getByRole('button', 'تم الشحن').tap();
  await dialog.getByRole('button', 'تأكيد الشحن').doubleTap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(card('قيد التنفيذ')).toContainText('تم الشحن', { timeout: 15_000 });
  expect(await browser.evaluate(() => (window as unknown as { sentMoves: string[] }).sentMoves.length)).toBe(1);
  expect((await onServer(browser, id)).status).toBe('shipped');
  await browser.reload();
  await card('قيد التنفيذ').getByRole('button', 'تم التسليم').tap({ timeout: 15_000 });
  await expect(dialog.getByRole('heading', 'تسليم الطلب')).toBeVisible();
  const amount = dialog.getByLabel(/^المبلغ المقبوض \(\$\)/);
  await expect(amount).toHaveValue('450');
  await amount.fill('440');
  await dialog.getByRole('button', 'تأكيد التسليم').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  // Delivered: the card leaves the board with a notice that says where it went. The focus goes to the card that took
  // its place, and to the notice when it was the last one there.
  await expect(main.getByRole('article').filter({ hasText: description })).toHaveCount(0, { timeout: 15_000 });
  const notice = main.getByRole('status').filter({ hasText: `#${id}` });
  await expect(notice).toContainText('السجلّ');
  if (await lane('قيد التنفيذ').getByRole('article').count() === 0) await expect(notice.getByRole('button', 'فتح السجلّ')).toBeFocused();
  else await expect.poll(() => browser.evaluate(() => document.activeElement?.closest('[data-lane]')?.getAttribute('aria-label') ?? '')).toBe('قيد التنفيذ');
  const delivered = await onServer(browser, id);
  expect(delivered.status).toBe('completed');
  expect(delivered.collection.amount).toBe(440);

  // The log lists it twice this month: accepted at $450, and $440 received.
  await notice.getByRole('button', 'فتح السجلّ').tap();
  const rows = requestRows(browser, main, id);
  await expect(rows.filter({ hasText: 'قُبض عند التسليم' })).toContainText('$440', { timeout: 15_000 });
  await expect(rows.filter({ hasText: 'قُبل الطلب' })).toContainText('$450');
  // A row opens the request beside the log.
  const panel = await openRequest(screen, rows.filter({ hasText: 'قُبض عند التسليم' }));
  await expect(panel).toContainText('تم التسليم', { timeout: 15_000 });
  await expect(panel.getByRole('region', 'حالة الطلب')).toContainText('$440');
});

test('the admin rejects one request, closes another and cancels a third from its panel', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const toReject = uniqueText('A mother-of-pearl chess set');
  const toClose = uniqueText('A brass lantern pair');
  const toCancel = uniqueText('A damask table runner');
  const rejectId = await sendCustomOrder(app.baseUrl, toReject);
  const closeId = await sendCustomOrder(app.baseUrl, toClose);
  const cancelId = await sendCustomOrder(app.baseUrl, toCancel);
  const main = screen.getByRole('main');
  const dialog = requestDialog(screen);
  const panel = requestPanel(screen);
  const status = panel.getByRole('region', 'حالة الطلب');

  // «رفض الطلب»: the reason is optional; the request leaves the board for the log.
  await openIn('ar', { app, browser }, `/special-requests?request=${rejectId}`);
  await panel.getByRole('button', 'رفض الطلب').tap({ timeout: 15_000 });
  await expect(dialog.getByRole('heading', 'رفض الطلب')).toBeVisible();
  expect.soft(await growingNoteProblems(browser, dialog.getByLabel(/^سبب الرفض \(اختياري\)/))).toEqual([]);
  await dialog.getByLabel(/^سبب الرفض \(اختياري\)/).fill('لا نصنع هذا النوع من المنتجات');
  await dialog.getByRole('button', 'رفض الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(status).toContainText('رُفض في', { timeout: 15_000 });
  await expect(status).toContainText('لا نصنع هذا النوع من المنتجات');
  await expect(status).toContainText('في السجلّ');
  await expect(panel.getByRole('button', 'رفض الطلب')).toHaveCount(0);
  expect((await onServer(browser, rejectId)).status).toBe('rejected');

  // «إغلاق الطلب»: no note needed.
  await app.open(`/special-requests?request=${closeId}`);
  await panel.getByRole('button', 'إغلاق الطلب').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'إغلاق الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await browser.reload();
  await expect(status).toContainText('أُغلق في', { timeout: 15_000 });
  await expect(panel).not.toContainText(/رُفض|مرفوض/);
  expect((await onServer(browser, closeId)).status).toBe('closed');

  // «إلغاء الطلب» after acceptance: the agreed price stays with it.
  await moveOnServer(browser, cancelId, 'accept', { price: 300 });
  await app.open(`/special-requests?request=${cancelId}`);
  await panel.getByRole('button', 'إلغاء الطلب').tap({ timeout: 15_000 });
  await expect(dialog.getByRole('heading', 'إلغاء الطلب')).toBeVisible();
  await dialog.getByLabel(/^سبب الإلغاء \(اختياري\)/).fill('سافر الزبون');
  await dialog.getByRole('button', 'تأكيد الإلغاء').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(status).toContainText('أُلغي بعد قبوله في', { timeout: 15_000 });
  await expect(status).toContainText('$300');
  await expect(status).toContainText('سافر الزبون');
  expect((await onServer(browser, cancelId)).status).toBe('cancelled');

  // None of the three is on the board.
  await app.open('/special-requests');
  await expect(main.getByRole('region', 'بانتظارنا')).toBeVisible({ timeout: 15_000 });
  for (const text of [toReject, toClose, toCancel]) {
    await expect(main.getByRole('article').filter({ hasText: text })).toHaveCount(0);
  }
});

test('a step another tab already made is refused with the board’s own text, in Arabic and English', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const panel = requestPanel(screen);

  // Arabic: «تم الشحن» was already done elsewhere, so this tab's «تم الشحن» would skip ahead.
  const shippedId = await sendCustomOrder(app.baseUrl, uniqueText('A copper coffee set'));
  await openIn('ar', { app, browser }, `/special-requests?request=${shippedId}`);
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await moveOnServer(browser, shippedId, 'accept', { price: 120 });
  await browser.reload();
  await expect(panel.getByRole('button', 'تم الشحن')).toBeVisible({ timeout: 15_000 });
  await moveOnServer(browser, shippedId, 'advance', { status: 'shipped' });
  const dialog = requestDialog(screen);
  const refusal = () => dialog.getByRole('alert').filter({ hasNot: screen.getByRole('button', /^(Dismiss notification|إغلاق الإشعار)$/) });
  await panel.getByRole('button', 'تم الشحن').tap();
  await dialog.getByRole('button', 'تأكيد الشحن').tap();
  await expect(refusal()).toHaveText(
    'تغيّرت مرحلة هذا الطلب في مكان آخر، ولا يمكن تخطّي مرحلة. تعرض الصفحة الآن مرحلته الحالية.',
    { timeout: 15_000 },
  );
  await dialog.getByRole('button', 'إلغاء').tap();
  // The page reloads the request: the next step is now «تم التسليم», and its window does not repeat the refusal.
  await expect(panel.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });
  await new Promise((resolve) => { setTimeout(resolve, 1000); }); // the new button ignores presses for a moment (useSettledPress)
  await panel.getByRole('button', 'تم التسليم').tap({ timeout: 15_000 });
  await expect(dialog.getByRole('heading', 'تسليم الطلب')).toBeVisible();
  await expect(refusal()).toHaveCount(0);
  await dialog.getByRole('button', 'إلغاء').tap();

  // English: the request was decided elsewhere while this tab offered «Send the price».
  const decidedId = await sendCustomOrder(app.baseUrl, uniqueText('A painted wooden tray'));
  await openIn('en', { app, browser }, `/special-requests?request=${decidedId}`);
  await expect(panel.getByRole('button', 'Send the price to the customer')).toBeEnabled({ timeout: 15_000 });
  await moveOnServer(browser, decidedId, 'close');
  await panel.getByRole('button', 'Send the price to the customer').tap();
  await dialog.getByLabel(/^Price \(\$\)/).fill('90');
  await dialog.getByRole('button', 'Send the price').tap();
  // The same text also shows as a toast, which sits inside the open dialog (toastTopLayer.mjs).
  await expect(refusal()).toHaveText(
    'This request was already decided elsewhere. The page now shows its current state.',
    { timeout: 15_000 },
  );
  await dialog.getByRole('button', 'Cancel').tap();
  await discardTyped(screen, true);
  await expect(panel.getByRole('region', 'Request status')).toContainText('Closed on', { timeout: 15_000 });
});

test('the board filters stay in the address, and a typed price asks before its window closes', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const description = uniqueText('An inlaid jewellery box');
  const id = await sendCustomOrder(app.baseUrl, description);
  const card = main.getByRole('article').filter({ hasText: description });
  const search = main.getByRole('searchbox', 'بحث في الطلبات');
  const custom = main.getByRole('group', 'نوع الطلب').getByRole('button', /^المخصصة/);

  await openIn('ar', { app, browser });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await custom.tap();
  await search.fill(String(id));
  await expect(card).toBeVisible();
  await browser.reload();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(search).toHaveValue(String(id));
  await expect(custom).toHaveAttribute('aria-pressed', 'true');
  // A type the board does not know shows every request.
  await app.open('/special-requests?type=unknown');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(custom).toHaveAttribute('aria-pressed', 'false');

  await card.getByRole('button', 'أرسل السعر للعميل').tap();
  const dialog = screen.getByRole('dialog', 'أرسل السعر للعميل');
  const price = dialog.getByLabel(/^السعر \(\$\)/);
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await expect(price).toBeFocused();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await price.fill('90');
  await browser.keyboard.press('Escape');
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(price).toHaveValue('90');
  await dialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect((await onServer(browser, id)).status).toBe('new');
});

// #404: a request opens beside its column, so the admin goes through the column without closing it.
test('‹, › and the keys go through a column, a priced request leaves it, and Back closes the panel', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const panel = requestPanel(screen);
  const word = `Orange blossom ${Date.now()}`;
  const ids: number[] = [];
  for (const item of ['tray', 'frame', 'box']) ids.push(await sendCustomOrder(app.baseUrl, `${word} ${item}`));
  const [tray, frame, box] = ids;
  const ours = main.getByRole('region', 'بانتظارنا');

  await openIn('ar', { app, browser });
  await main.getByRole('searchbox', 'بحث في الطلبات').fill(word);
  await expect(ours.getByRole('article')).toHaveCount(3, { timeout: 15_000 });
  await openRequest(screen, requestCard(browser, ours, tray));
  await expect(browser).toHaveURL(new RegExp(`request=${tray}`));
  // Reading a new request does not take its card from its place.
  await panel.getByRole('button', 'الطلب التالي').tap();
  await expect(panel).toContainText(`#${frame}`);
  await browser.keyboard.press('j');
  await expect(panel).toContainText(`#${box}`);
  await browser.keyboard.press('k');
  await expect(panel).toContainText(`#${frame}`);

  // Its price is sent from the panel: the request stays open, and › goes on in the column it left.
  await panel.getByRole('button', 'أرسل السعر للعميل').tap();
  const dialog = requestDialog(screen);
  await dialog.getByLabel(/^السعر \(\$\)/).fill('$1,250.50');
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(panel.getByRole('region', 'حالة الطلب')).toContainText('$1,250.50', { timeout: 15_000 });
  expect((await onServer(browser, frame)).quote.price).toBe(1250.5);
  await browser.keyboard.press('j');
  await expect(panel).toContainText(`#${box}`);

  // The browser's Back closes the panel, with the search as it was, and the focus is on the card it showed last.
  await browser.back();
  await expect(panel).toHaveCount(0);
  await expect(main.getByRole('searchbox', 'بحث في الطلبات')).toHaveValue(word);
  await expect(ours.getByRole('article')).toHaveCount(2);
  await expect(requestCard(browser, ours, box).getByRole('button').first()).toBeFocused();
  await expect(requestCard(browser, main.getByRole('region', 'بانتظار العميل'), frame)).toBeVisible();
});

test('a request marked unread closes and stays unread, and the search says when nothing matches', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A pierced copper lamp'));
  await openIn('ar', { app, browser });
  const card = requestCard(browser, main, id);
  const panel = await openRequest(screen, card);
  await expect.poll(async () => (await onServer(browser, id)).unread, { timeout: 15_000 }).toBe(false);
  await panel.getByRole('button', 'تحديد كغير مقروء').tap();
  await expect(panel).toHaveCount(0);
  await expect(browser).toHaveURL(/\/special-requests$/);
  await expect(card.getByRole('img', 'غير مقروء')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await onServer(browser, id)).unread, { timeout: 15_000 }).toBe(true);

  await main.getByRole('searchbox', 'بحث في الطلبات').fill('nothing like this');
  await expect(main).toContainText('لا طلبات تطابق البحث والتصفية');
  await main.getByRole('button', 'مسح البحث والتصفية').tap();
  await expect(card).toBeVisible();
});

test('the customer reads the price that is recorded, also in the admin’s own words', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A shell comb'));
  await openIn('ar', { app, browser });
  await requestCard(browser, screen.getByRole('main'), id).getByRole('button', 'أرسل السعر للعميل').tap({ timeout: 15_000 });
  const dialog = requestDialog(screen);
  const price = dialog.getByLabel(/^السعر \(\$\)/);
  const message = dialog.getByLabel(/^الرسالة إلى العميل/);
  // Two of them were asked for, and the price is for both.
  await expect(dialog).toContainText('للطلب كله: قطعتان.');
  await price.fill('1400');
  await message.fill(`أهلاً. طلبك المخصص #${id} بسعر $1,400 مع التوصيل.`);
  await price.fill('450');
  await expect(message).toHaveValue(`أهلاً. طلبك المخصص #${id} بسعر $450 مع التوصيل.`);
  // A message without the price is not sent.
  await message.fill('سنجهّزه خلال أسبوع.');
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await expect(dialog.getByRole('alert')).toContainText('لا تذكر الرسالة $450');
  await expect(message).toBeFocused();
  expect((await onServer(browser, id)).quote).toBe(null);
  await message.fill('سنجهّزه خلال أسبوع. السعر 450 دولاراً.');
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  const quoted = await onServer(browser, id);
  expect(quoted.quote.price).toBe(450);
  const customerApi = await customerSession(app.baseUrl);
  const talk = await (await customerApi(`/api/customers/support-conversations/${quoted.support_conversation.id}`)).json();
  expect(talk.data.messages.map((m: { body: string }) => m.body)).toContain('سنجهّزه خلال أسبوع. السعر 450 دولاراً.');
});

test('an opened request goes with its address: the arrows, a window over it and a number that does not exist', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const panel = requestPanel(screen);
  const word = `Damask rose ${Date.now()}`;
  // `waiting` is sent and priced first, so it stands first also when both prices were saved in the same second.
  const [waiting, priced, ended] = [await sendCustomOrder(app.baseUrl, `${word} one`), await sendCustomOrder(app.baseUrl, `${word} two`), await sendCustomOrder(app.baseUrl, `${word} three`)];
  await openIn('ar', { app, browser });
  await moveOnServer(browser, ended, 'close');
  await moveOnServer(browser, waiting, 'quote', { price: 60, message: 'السعر $60.' });
  await app.open(`/special-requests?q=${encodeURIComponent(word)}`);

  // Priced from its own panel, closed and opened again in the column it moved to: the arrows are that column's.
  await openRequest(screen, requestCard(browser, main.getByRole('region', 'بانتظارنا'), priced));
  await panel.getByRole('button', 'أرسل السعر للعميل').tap();
  await requestDialog(screen).getByLabel(/^السعر \(\$\)/).fill('75');
  await requestDialog(screen).getByRole('button', 'أرسل السعر').tap();
  await expect(requestDialog(screen)).toBeHidden({ timeout: 15_000 });
  await browser.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await openRequest(screen, requestCard(browser, main.getByRole('region', 'بانتظار العميل'), priced));
  await expect(panel).toContainText('2 / 2');
  await panel.getByRole('button', /^الطلب السابق/).tap();
  await expect(browser).toHaveURL(new RegExp(`request=${waiting}`));
  await panel.getByRole('button', /^الطلب التالي/).tap();
  await expect(browser).toHaveURL(new RegExp(`request=${priced}`));

  // The browser's Back closes the window over the request with it.
  await panel.getByRole('button', 'العميل وافق').tap();
  await expect(requestDialog(screen)).toBeVisible();
  await browser.back();
  await expect(panel).toHaveCount(0);
  await expect(requestDialog(screen)).toHaveCount(0);

  // What left the board is found under it.
  const left = main.getByRole('region', 'خرجت من اللوحة');
  await expect(left.getByRole('article')).toHaveCount(1);
  await expect(await openRequest(screen, requestCard(browser, left, ended))).toContainText('مغلق');
  await browser.back();
  await expect(requestCard(browser, main.getByRole('region', 'بانتظار العميل'), waiting)).toBeVisible();

  await app.open('/special-requests?request=999999');
  await expect(screen.getByRole('alert').filter({ hasText: 'لا يوجد طلب برقم #999999' }).first()).toBeVisible({ timeout: 15_000 });
  await expect(browser).toHaveURL(/\/special-requests$/);
});
