import { choosePreference } from './support/account.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { chooseStartCustomer } from './support/startCustomer.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, '../../store-manager-dashboard/tests/fixtures/product-request.png');

test('admin uses internal conversations tab with live Reverb, image attachment, AR/EN, dark mode and mobile viewport', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('navigation').getByRole('link', 'الرسائل').tap();
  await expect(screen.getByRole('tab', 'المحادثات الداخلية')).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('tab', 'دعم العملاء')).toBeVisible();
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('button', 'محادثة جديدة').tap();
  // The manager picker is a modal dialog (#166): it filters the managers, Escape closes it,
  // and focus returns to the + that opened it.
  const managerPicker = screen.getByRole('dialog', 'اختر مديراً نشطاً');
  await expect(managerPicker).toBeVisible({ timeout: 10_000 });
  await managerPicker.getByLabel('تصفية المدراء').fill('no-such-manager-zzz');
  await expect(managerPicker.getByText('لا يوجد مدراء مطابقون للبحث')).toBeVisible();
  await expect(managerPicker.getByText('لا يوجد مدراء نشطون متاحون.')).toHaveCount(0);
  await browser.keyboard.press('Escape');
  await expect(managerPicker).toBeHidden();
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('محادثة جديدة');
  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(managerPicker).toBeVisible({ timeout: 10_000 });
  await expect(managerPicker.getByLabel('تصفية المدراء')).toHaveValue('');
  await managerPicker.getByRole('button', /مدير متجر \(/).first().tap();
  await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });

  const messageText = 'Admin stock audit note 2026';
  const sendPromise = browser.waitForResponse(/\/api\/staff\/internal-conversations\/\d+\/messages$/);
  await screen.getByLabel('ملف الصورة المرفقة').setInputFiles(fixtureImagePath);
  await screen.getByLabel('نص الرسالة').fill(messageText);
  await screen.getByRole('button', 'إرسال').tap();
  const sendResponse = await sendPromise;
  expect(sendResponse.status).toBe(201);

  await expect(screen.getByText(messageText).first()).toBeVisible({ timeout: 10_000 });
  const hasPrivateImage = await browser.evaluate(() => {
    const img = document.querySelector<HTMLImageElement>('.im-msg-image');
    return Boolean(img && img.src.includes('/api/staff/internal-conversations/'));
  });
  expect(hasPrivateImage).toBe(true);

  // Verify keyboard-accessible image preview: Enter opens lightbox with focus on close button, Escape closes & returns focus.
  const imgBtn = screen.getByRole('button', /فتح معاينة الصورة/).first();
  await expect(imgBtn).toBeVisible({ timeout: 5_000 });
  await browser.evaluate(() => {
    const btn = document.querySelector<HTMLButtonElement>('.im-msg-image-btn');
    btn?.focus();
    btn?.click();
  });
  const lightbox = screen.getByRole('dialog', 'معاينة الصورة');
  await expect(lightbox).toBeVisible({ timeout: 5_000 });
  const closeBtnFocused = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.getAttribute('aria-label') === 'إغلاق معاينة الصورة') return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(closeBtnFocused).toBe(true);
  await browser.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await expect(lightbox).toHaveCount(0);
  const focusReturned = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.classList.contains('im-msg-image-btn')) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(focusReturned).toBe(true);

  // Switch to English + Dark + Mobile 390x844 via approved header Account Menu (no duplicate page-local controls).
  const duplicatePrefCount = await browser.evaluate(() => document.querySelectorAll('.im-shell .auth-preferences').length);
  expect(duplicatePrefCount).toBe(0);
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  await expect(screen.getByRole('tab', 'Internal conversations')).toBeVisible({ timeout: 5_000 });
  await expect(screen.getByRole('tab', 'Customer support')).toBeVisible();

  // Each choice stands on its own ground (#404).
  const subtabGrounds = await browser.evaluate(() => (
    Array.from(document.querySelectorAll('.im-subtabs button')).map((tab) => getComputedStyle(tab).backgroundColor)
  ));
  expect(subtabGrounds.length).toBeGreaterThan(0);
  expect(subtabGrounds).not.toContain('rgba(0, 0, 0, 0)');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to conversations')).toBeVisible({ timeout: 5_000 });
});

// #243: a failed request shows the panel's Arabic copy, never the server's English text.
test('the internal and fulfillment panels explain a failed load in Arabic, never in the server text', { session: 'admin' }, async ({ app, browser, screen }) => {
  const failures = { internal: true, fulfillment: true };
  const serverText = { internal: 'Unable to retrieve internal conversations right now.', fulfillment: 'Unable to retrieve fulfillment messages right now.' };
  const listRoute = /\/api\/staff\/(internal-conversations|fulfillment-messages)(\?|$)/;
  await browser.route(listRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const kind = pathname.endsWith('/fulfillment-messages') ? 'fulfillment' : 'internal';
    if (route.request.method === 'GET' && failures[kind]) {
      await route.fulfill({ status: 503, json: { message: serverText[kind] } });
      return;
    }
    await route.continue();
  });

  await app.open('/messages');
  const banner = screen.getByRole('alert').filter({ hasText: 'إعادة المحاولة' });
  await expect(banner).toContainText('تعذّر تحميل المحادثات', { timeout: 15_000 });
  await expect(screen.getByText('لا توجد محادثات داخلية بعد')).toHaveCount(0);
  await expect(screen.getByText(serverText.internal)).toHaveCount(0);
  failures.internal = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);

  await screen.getByRole('button', 'رسائل مهام التجهيز').tap();
  await expect(banner).toContainText('تعذّر تحميل رسائل التجهيز', { timeout: 10_000 });
  await expect(screen.getByText('لا توجد رسائل مهام تجهيز')).toHaveCount(0);
  await expect(screen.getByText(serverText.fulfillment)).toHaveCount(0);
  failures.fulfillment = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);
  await browser.unroute(listRoute);
});

test('#179 a half-written reply or support thread asks before it is lost', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const question = screen.getByText('لديك تغييرات غير محفوظة. هل تريد تجاهلها؟');
  await app.open('/messages');
  await main.getByRole('button', 'رسائل مهام التجهيز').tap();
  await expect(browser).toHaveURL(/section=fulfillment/);
  await browser.reload();
  await expect(main.getByRole('button', 'رسائل مهام التجهيز')).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });

  await main.getByRole('button', /DA-E2E-70-001/).filter({ hasText: 'Damascene Art Downtown' }).tap();
  const reply = main.getByLabel('نص رسالة التجهيز');
  await reply.fill('ملاحظة لم تُرسل');
  await main.getByRole('tab', /دعم العملاء/).tap();
  await expect(question).toBeVisible();
  await screen.getByRole('button', 'متابعة التعديل').tap();
  await expect(reply).toHaveValue('ملاحظة لم تُرسل');
  await main.getByRole('tab', /دعم العملاء/).tap();
  await screen.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(main.getByRole('tab', /دعم العملاء/)).toHaveAttribute('aria-selected', 'true');

  // The start form names each missing field under it, goes to the first, and asks before typed text closes.
  await main.getByRole('button', 'محادثة دعم جديدة').tap();
  const dialog = screen.getByRole('dialog', 'محادثة دعم جديدة');
  await dialog.getByRole('button', 'بدء المحادثة').tap();
  await expect(dialog.getByText('اختر العميل.')).toBeVisible();
  await expect(dialog.getByText('اكتب الموضوع.')).toBeVisible();
  await expect(dialog.getByRole('combobox', 'اختر العميل')).toBeFocused();
  await browser.keyboard.press('Escape');
  await dialog.getByLabel('موضوع الدعم').fill('موضوع لم يُرسل');
  await expect(dialog.getByText('اكتب الموضوع.')).toHaveCount(0);
  await browser.keyboard.press('Escape');
  await expect(question).toBeVisible();
  await screen.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(dialog).toBeHidden();
  await main.getByRole('button', 'محادثة دعم جديدة').tap();
  await expect(dialog.getByLabel('موضوع الدعم')).toHaveValue('');
});

// #243: a fulfillment reply reaches the open thread over its private channel, as internal and support messages do.
test('a branch reply on a fulfillment task reaches the open Admin thread without a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  await app.open('/messages');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', 'رسائل مهام التجهيز').tap();
  const thread = screen.getByRole('button', /DA-E2E-70-001/).filter({ hasText: 'Damascene Art Downtown' });
  await thread.tap();
  await expect(screen.getByLabel('نص رسالة التجهيز')).toBeVisible({ timeout: 10_000 });
  const allocationId = await browser.evaluate(async () => {
    const response = await fetch('/api/staff/fulfillment-messages', { headers: { Accept: 'application/json' } });
    const threads = (await response.json()).data.threads as Array<{ allocation_id: number; order_number: string; source_store_name: string }>;
    return threads.find((item) => item.order_number === 'DA-E2E-70-001' && item.source_store_name === 'Damascene Art Downtown')?.allocation_id ?? 0;
  });
  expect(allocationId).toBeGreaterThan(0);
  // Give the panel time to join its private channel; the result is checked after the reply.
  const subscribed = await browser.evaluate(async () => {
    type PusherChannel = { name: string; subscribed: boolean };
    const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
    const start = Date.now();
    while (Date.now() - start < 5_000) {
      if ((pusher?.instances ?? []).some((client) => client.allChannels()
        .some((channel) => channel.name.startsWith('private-fulfillment-messages.') && channel.subscribed))) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  });

  // The branch manager answers from its task card (the store-manager task route).
  const branch = await signInStaffApi(app.baseUrl, credentials.user('manager').username);
  const reply = `Branch packed the bowl ${Date.now()}`;
  const sent = await branch(`/api/store-manager/order-fulfillment-tasks/${allocationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body: reply }),
  });
  expect(sent.status).toBe(201);

  // The open thread shows it, and the task list shows it as the task's latest message.
  await expect(screen.getByText(reply)).toHaveCount(2, { timeout: 10_000 });
  await expect(screen.getByText(reply).last()).toBeVisible();
  expect(subscribed).toBe(true);
  await expect(browser).toHaveURL(/\/messages/);
});

// A signed-in staff API client: carries the staff session cookie and its scoped CSRF token. It sends
// the seed's public password, as `tests/support/staffSignIn.ts` does.
async function signInStaffApi(baseUrl: string, email: string) {
  const origin = new URL(baseUrl).origin;
  const cookies = new Map<string, string>();
  const send = async (apiPath: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Origin', origin);
    headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    if (init.body) headers.set('Content-Type', 'application/json');
    const csrf = cookies.get('XSRF-STAFF');
    if (csrf && (init.method ?? 'GET').toUpperCase() !== 'GET') headers.set('X-XSRF-TOKEN', decodeURIComponent(csrf));
    const response = await fetch(new URL(apiPath, origin), { ...init, headers, redirect: 'manual' });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';');
      const separator = pair.indexOf('=');
      if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  };

  const bootstrap = await send('/sanctum/staff/csrf-cookie');
  if (!bootstrap.ok) throw new Error(`Staff CSRF bootstrap failed (${bootstrap.status}).`);
  const login = await send('/api/staff/login', { method: 'POST', body: JSON.stringify({ email, password: process.env.E2E_USER_MANAGER_PASSWORD || 'password123' }) });
  if (!login.ok) throw new Error(`Staff login failed (${login.status}).`);
  return send;
}

// #243 (17.3, Q52): a failed send is an operation error: the app's toast says why in Arabic, the
// page holds no error banner, and the typed message stays in the composer.
test('a failed internal message send shows the app toast and keeps the draft', { session: 'admin' }, async ({ app, browser, screen }) => {
  const sendRoute = /\/api\/staff\/internal-conversations\/\d+\/messages$/;
  await browser.route(sendRoute, async (route) => {
    if (route.request.method === 'POST') {
      await route.fulfill({ status: 503, json: { message: 'Messaging is unavailable right now.' } });
      return;
    }
    await route.continue();
  });

  await app.open('/messages');
  await expect(screen.getByRole('button', 'محادثة جديدة')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(screen.getByText('اختر مديراً نشطاً')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('dialog', 'اختر مديراً نشطاً').getByRole('button', /مدير متجر \(/).first().tap();
  await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('نص الرسالة').fill('A note that could not be sent');
  await screen.getByRole('button', 'إرسال').tap();

  const toast = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: /تعذّر إرسال الرسالة|الخادم/ });
  await expect.soft(toast).toBeVisible({ timeout: 10_000 });
  await expect.soft(screen.getByRole('main').getByRole('alert').filter({ hasText: /تعذّر إرسال الرسالة|الخادم/ })).toHaveCount(0);
  await expect(screen.getByText('Messaging is unavailable right now.')).toHaveCount(0);
  await expect(screen.getByLabel('نص الرسالة')).toHaveValue('A note that could not be sent');
  await browser.unroute(sendRoute);
});

// Opens the first conversation that is not open, or goes back to the one it came from.
const openOtherConversation = (browser) => browser.evaluate(() => {
  const rows = [...document.querySelectorAll<HTMLButtonElement>('.im-conv-item')];
  const from = rows.find((row) => row.dataset.active === 'true');
  const to = rows.find((row) => row.dataset.previous === 'true') ?? rows.find((row) => row !== from)!;
  rows.forEach((row) => { delete row.dataset.previous; });
  from!.dataset.previous = 'true';
  to.click();
});

// Text typed for one person must never show, or go, to another: each conversation keeps its own.
test('#179 a half-written reply stays with its own conversation in the three message sections', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const openOther = () => openOtherConversation(browser);

  await app.open('/messages');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  const picker = screen.getByRole('dialog', 'اختر مديراً نشطاً');
  for (const index of [0, 1]) {
    await main.getByRole('button', 'محادثة جديدة').tap();
    await picker.getByRole('button', /مدير/).nth(index).tap();
    await expect(picker).toBeHidden();
  }
  const note = main.getByLabel('نص الرسالة');
  await main.getByLabel('ملف الصورة المرفقة').setInputFiles(fixtureImagePath);
  await note.fill('ملاحظة لمدير واحد فقط');
  await openOther();
  await expect(note).toHaveValue('');
  await expect(main.getByRole('button', 'إزالة الصورة')).toHaveCount(0);
  // Sending empties the box of this conversation only.
  await note.fill('رسالة للمدير الآخر');
  const sent = browser.waitForResponse(/\/api\/staff\/internal-conversations\/\d+\/messages$/);
  await main.getByRole('button', 'إرسال').tap();
  expect((await sent).status).toBe(201);
  await expect(note).toHaveValue('');
  await openOther();
  await expect(note).toHaveValue('ملاحظة لمدير واحد فقط');
  await note.fill('');
  await main.getByRole('button', 'إزالة الصورة').tap();

  await main.getByRole('button', 'رسائل مهام التجهيز').tap();
  await main.getByRole('button', /DA-E2E-70-001/).first().tap();
  const task = main.getByLabel('نص رسالة التجهيز');
  await task.fill('ملاحظة لمهمة واحدة فقط');
  await openOther();
  await expect(task).toHaveValue('');
  await openOther();
  await expect(task).toHaveValue('ملاحظة لمهمة واحدة فقط');
  await task.fill('');

  await main.getByRole('tab', /دعم العملاء/).tap();
  const start = screen.getByRole('dialog', 'محادثة دعم جديدة');
  for (const subject of ['موضوع أول للمسودات', 'موضوع ثانٍ للمسودات']) {
    await main.getByRole('button', 'محادثة دعم جديدة').tap();
    await chooseStartCustomer(start, browser, credentials.user('customer').username);
    await start.getByLabel('موضوع الدعم').fill(subject);
    await start.getByLabel('الرسالة الأولى للدعم').fill('مرحباً');
    await start.getByRole('button', 'بدء المحادثة').tap();
    await expect(main.getByRole('heading', subject)).toBeVisible({ timeout: 10_000 });
  }
  const support = main.getByLabel('نص رد الدعم');
  await support.fill('رد لعميل واحد فقط');
  await main.getByRole('button', /موضوع أول للمسودات/).tap();
  await expect(main.getByRole('heading', 'موضوع أول للمسودات')).toBeVisible();
  await expect(support).toHaveValue('');
  await main.getByRole('button', /موضوع ثانٍ للمسودات/).tap();
  await expect(support).toHaveValue('رد لعميل واحد فقط');
});

test('#179 a late answer for one conversation never replaces the open one', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/messages');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  const picker = screen.getByRole('dialog', 'اختر مديراً نشطاً');
  for (const index of [0, 1]) {
    await main.getByRole('button', 'محادثة جديدة').tap();
    await picker.getByRole('button', /مدير/).nth(index).tap();
    await expect(picker).toBeHidden();
  }
  const note = main.getByLabel('نص الرسالة');
  await note.fill('رسالة تبقى في محادثتها');
  await main.getByRole('button', 'إرسال').tap();
  const message = main.getByText('رسالة تبقى في محادثتها').last();
  await expect(note).toHaveValue('');

  // The other conversation fails to load, and its second try is still running when staff come back.
  const thread = /\/api\/staff\/internal-conversations\/\d+$/;
  let tries = 0;
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await browser.route(thread, async (route) => {
    tries += 1;
    if (tries > 2) return route.continue();
    if (tries === 2) await held;
    return route.fulfill({ status: 500, json: { message: 'SQLSTATE' } });
  });
  await openOtherConversation(browser);
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل الرسائل' });
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect.poll(() => tries).toBe(2);
  await openOtherConversation(browser);
  await expect.poll(() => tries).toBe(3);
  await expect(message).toBeVisible();
  const late = browser.waitForResponse(thread);
  answer();
  await late;

  await expect(failure).toHaveCount(0);
  await expect(message).toBeVisible();
  await browser.unroute(thread);
});
