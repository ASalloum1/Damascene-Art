import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';
import { staffXsrfToken } from './support/staffSignIn';

// #260: the admin moves a custom order («طلب مخصص») through its stages on the board:
// follow-up stages one step at a time, accept at the agreed price, then «قيد التجهيز» →
// «تم الشحن» → «تم التسليم»; or reject, close, or cancel after acceptance. Every change
// is saved on the server, so it is still there after F5. Each test sends its own order
// through the customer API, so the rows seeded for other suites stay as they are.

async function openIn(language: 'ar' | 'en', { app, browser }, path = '/special-requests') {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open(`/?special-request-stages=${language}`);
  await browser.evaluate((chosen: string) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  }, language);
  await app.open(path);
}

/** Sends a custom order with one «أخرى» line described by `description`; returns its id. */
async function sendCustomOrder(baseUrl: string, description: string) {
  const customer = credentials.user('customer');
  const customerApi = await signInCustomer(baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const body = new FormData();
  body.set('type', 'custom');
  body.set('lines[0][quantity]', '2');
  body.set('lines[0][description]', description);
  body.set('budget', '400');
  const response = await customerApi('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

/** A stage change made behind the page's back, as another admin tab would. */
async function moveOnServer(browser, id: number, action: string, body: Record<string, unknown> = {}, method = 'POST') {
  const status = await browser.evaluate(async ([requestId, path, payload, verb, token]: [number, string, Record<string, unknown>, string, string]) => {
    const response = await fetch(`/api/admin/special-requests/${requestId}/${path}`, {
      method: verb,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify(payload),
    });
    return response.status;
  }, [id, action, body, method, await staffXsrfToken(browser)]);
  expect(status).toBe(200);
}

// A field's label also holds its hint (and any error), so labels match from the start.
const uniqueText = (label: string) => `${label} ${Date.now()}-${Math.round(Math.random() * 1e6)}`;

test('the admin takes a custom order from pricing to delivered, and every step survives a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const description = uniqueText('A carved walnut jewellery box');
  const id = await sendCustomOrder(app.baseUrl, description);
  await openIn('ar', { app, browser });
  const main = screen.getByRole('main');
  const card = (column: string) => main.getByRole('region', column).getByRole('article').filter({ hasText: description });

  await expect(card('جديد')).toBeVisible({ timeout: 15_000 });
  // The follow-up stages, one step at a time from the card.
  const steps: Array<[string, string]> = [
    ['بدء المعالجة', 'قيد المعالجة'],
    ['تم الرد على الزبون', 'تم الرد'],
    ['تحويل إلى التسعير', 'بانتظار التسعير'],
    ['أُرسل السعر للزبون', 'بانتظار موافقة الزبون على السعر'],
  ];
  let column = 'جديد';
  for (const [button, next] of steps) {
    await card(column).getByRole('button', button).tap();
    await expect(card(next)).toBeVisible({ timeout: 15_000 });
    await expect(card(column)).toHaveCount(0);
    await browser.reload();
    await expect(card(next)).toBeVisible({ timeout: 15_000 });
    column = next;
  }

  // Accepting needs the agreed price: without one the dialog refuses, in Arabic.
  await card(column).getByRole('button', 'قبول بالسعر المتفق عليه').tap();
  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'قبول الطلب')).toBeVisible();
  await dialog.getByRole('button', 'قبول الطلب').tap();
  await expect(dialog.getByRole('alert')).toHaveText('أدخل السعر المتفق عليه، رقماً أكبر من صفر.');
  await dialog.getByLabel(/^السعر المتفق عليه مع الزبون \(\$\)/).fill('0');
  await dialog.getByRole('button', 'قبول الطلب').tap();
  await expect(dialog.getByRole('alert')).toHaveText('أدخل السعر المتفق عليه، رقماً أكبر من صفر.');
  await browser.reload();
  await expect(card(column)).toBeVisible({ timeout: 15_000 });

  // Accepted at 450 $: the request joins «قيد التنفيذ» at «قيد التجهيز».
  await card(column).getByRole('button', 'قبول بالسعر المتفق عليه').tap();
  await dialog.getByLabel(/^السعر المتفق عليه مع الزبون \(\$\)/).fill('450');
  await dialog.getByRole('button', 'قبول الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  const executing = card('قيد التنفيذ');
  await expect(executing).toContainText('قيد التجهيز', { timeout: 15_000 });
  await browser.reload();
  await expect(executing).toContainText('قيد التجهيز', { timeout: 15_000 });
  await expect(executing).toContainText('من 450 $');

  // «تم الشحن», then «تم التسليم»: one step each, no skipping.
  await expect(executing.getByRole('button', 'تم التسليم')).toHaveCount(0);
  await executing.getByRole('button', 'تم الشحن').tap();
  await expect(executing.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });
  await browser.reload();
  await expect(executing).toContainText('تم الشحن', { timeout: 15_000 });
  await executing.getByRole('button', 'تم التسليم').tap();
  // Delivered: the request leaves the board.
  await expect(executing).toHaveCount(0, { timeout: 15_000 });
  await browser.reload();
  await expect(main.getByRole('region', 'جديد')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('article').filter({ hasText: description })).toHaveCount(0);

  await app.open(`/special-requests?request=${id}`);
  const stage = main.getByRole('region', 'المرحلة');
  await expect(stage.getByRole('listitem').filter({ hasText: 'تم التسليم' })).toHaveAttribute('aria-current', 'step', { timeout: 15_000 });
  const decision = main.getByRole('region', 'القرار');
  await expect(decision).toContainText('بسعر 450 $');
  await expect(decision).toContainText('يراه الزبون في «طلباتي»: تم التسليم');
});

test('the admin rejects one custom order and closes another, each with its own end after a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const toReject = uniqueText('A mother-of-pearl chess set');
  const toClose = uniqueText('A brass lantern pair');
  const rejectId = await sendCustomOrder(app.baseUrl, toReject);
  const closeId = await sendCustomOrder(app.baseUrl, toClose);
  await openIn('ar', { app, browser });
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');

  // «رفض» on the card opens «كيف انتهى الطلب؟» with «رفض» chosen; the reason is optional.
  const rejectCard = main.getByRole('region', 'جديد').getByRole('article').filter({ hasText: toReject });
  await rejectCard.getByRole('button', 'رفض').tap();
  await expect(dialog.getByRole('group', 'كيف انتهى الطلب؟')).toBeVisible();
  await expect(dialog.getByRole('radio', /^رفض/)).toBeChecked();
  await dialog.getByLabel(/^سبب الرفض \(اختياري\)/).fill('لا نصنع هذا النوع من القطع');
  await dialog.getByRole('button', 'رفض الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(main.getByRole('article').filter({ hasText: toReject })).toHaveCount(0);
  await browser.reload();
  await expect(main.getByRole('region', 'جديد').getByRole('article').filter({ hasText: toClose })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('article').filter({ hasText: toReject })).toHaveCount(0);

  await app.open(`/special-requests?request=${rejectId}`);
  const stage = main.getByRole('region', 'المرحلة');
  const decision = main.getByRole('region', 'القرار');
  await expect(stage).toContainText('مرفوض', { timeout: 15_000 });
  await expect(decision.getByText(/^رُفض في /)).toBeVisible();
  await expect(decision).toContainText('السبب: لا نصنع هذا النوع من القطع');
  await expect(decision).toContainText('يراه الزبون في «طلباتي»: مرفوض');

  // «إغلاق الطلب» on the request page: the inquiry ended; no note needed.
  await app.open(`/special-requests?request=${closeId}`);
  await decision.getByRole('button', 'إغلاق الطلب').tap();
  await expect(dialog.getByRole('radio', /^إغلاق/)).toBeChecked();
  await dialog.getByRole('button', 'إغلاق الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(stage).toContainText('مغلق', { timeout: 15_000 });
  await browser.reload();
  await expect(stage).toContainText('مغلق', { timeout: 15_000 });
  await expect(decision.getByText(/^أُغلق في /)).toBeVisible();
  await expect(decision).toContainText('يراه الزبون في «طلباتي»: مغلق');
  await expect(decision).not.toContainText('رُفض');
  await expect(decision.getByRole('button', 'قبول الطلب')).toHaveCount(0);
});

test('the admin cancels an accepted custom order, which keeps its price', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A damask table runner'));
  await openIn('ar', { app, browser }, `/special-requests?request=${id}`);
  const main = screen.getByRole('main');
  await expect(main.getByRole('region', 'القرار')).toBeVisible({ timeout: 15_000 });
  await moveOnServer(browser, id, 'accept', { price: 300 });
  await browser.reload();

  const stage = main.getByRole('region', 'المرحلة');
  const dialog = screen.getByRole('dialog');
  await stage.getByRole('button', 'إلغاء الطلب').tap();
  await expect(dialog.getByRole('heading', 'إلغاء الطلب')).toBeVisible();
  await dialog.getByLabel(/^سبب الإلغاء \(اختياري\)/).fill('سافر الزبون');
  await dialog.getByRole('button', 'تأكيد الإلغاء').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(stage).toContainText('ملغي', { timeout: 15_000 });
  await browser.reload();
  await expect(stage).toContainText('ملغي', { timeout: 15_000 });
  await expect(stage.getByRole('button', 'تم الشحن')).toHaveCount(0);
  const decision = main.getByRole('region', 'القرار');
  await expect(decision).toContainText('بسعر 300 $');
  await expect(decision.getByText(/^أُلغي في /)).toBeVisible();
  await expect(decision).toContainText('السبب: سافر الزبون');
  await expect(decision).toContainText('يراه الزبون في «طلباتي»: ملغي');
});

test('a step another tab already made is refused with the board’s own text, in Arabic and English', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');

  // Arabic: «تم الشحن» was already done elsewhere, so this tab's «تم الشحن» would skip ahead.
  const shippedId = await sendCustomOrder(app.baseUrl, uniqueText('A copper coffee set'));
  await openIn('ar', { app, browser }, `/special-requests?request=${shippedId}`);
  await expect(main.getByRole('region', 'القرار')).toBeVisible({ timeout: 15_000 });
  await moveOnServer(browser, shippedId, 'accept', { price: 120 });
  await browser.reload();
  const stage = main.getByRole('region', 'المرحلة');
  await expect(stage.getByRole('button', 'تم الشحن')).toBeVisible({ timeout: 15_000 });
  await moveOnServer(browser, shippedId, 'advance', { status: 'shipped' });
  await stage.getByRole('button', 'تم الشحن').tap();
  await expect(stage.getByRole('alert')).toHaveText(
    'تغيّرت مرحلة هذا الطلب في مكان آخر، ولا يمكن تخطّي مرحلة. تعرض الصفحة الآن مرحلته الحالية.',
    { timeout: 15_000 },
  );
  // The page reloads the request: the next step is now «تم التسليم».
  await expect(stage.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });

  // English: the request was decided elsewhere while this tab offered «Accept».
  const decidedId = await sendCustomOrder(app.baseUrl, uniqueText('A painted wooden tray'));
  await openIn('en', { app, browser }, `/special-requests?request=${decidedId}`);
  const decision = main.getByRole('region', 'Decision');
  await expect(decision.getByRole('button', 'Accept')).toBeEnabled({ timeout: 15_000 });
  await moveOnServer(browser, decidedId, 'close');
  await decision.getByRole('button', 'Accept').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel(/^Price agreed with the customer \(\$\)/).fill('90');
  await dialog.getByRole('button', 'Accept').tap();
  await expect(dialog.getByRole('alert')).toHaveText(
    'This request was already decided elsewhere. The page now shows its current state.',
    { timeout: 15_000 },
  );
  await dialog.getByRole('button', 'Cancel').tap();
  await expect(main.getByRole('region', 'Stage')).toContainText('Closed', { timeout: 15_000 });
});
