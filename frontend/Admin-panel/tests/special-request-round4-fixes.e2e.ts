import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { closeRequest, openRequest, requestCard, requestDialog, requestPanel, requestRows } from '../../tests/support/requestsPage.mjs';
import { signInCustomer } from './support/customerApi.ts';
import { staffXsrfToken } from './support/staffSignIn';

// #245, prototype round 4, after a «new employee» walked the board in a browser (13 Dec 2026):
// the route ticks «شحن» once shipped, a press on the button that appears after a stage change
// waits a moment (a double click cannot skip a stage), each status has one name, the buttons
// and notices say what happens, and the log's rows read apart. Each test sends its own
// request through the customer API, so the rows other suites read stay as they are.

const CUSTOMER_PASSWORD = process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123';

async function openIn(language: 'ar' | 'en', { app, browser }, path = '/special-requests', width = 1440) {
  await browser.setViewport({ width, height: 900 });
  await app.open(`/?special-request-round4=${language}-${width}`);
  await browser.evaluate((chosen: string) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  }, language);
  await app.open(path);
}

const uniqueText = (label: string) => `${label} ${Date.now()}-${Math.round(Math.random() * 1e6)}`;

// One customer sign-in for the whole file: the login limiter counts every sign-in, and the
// suites after this one sign the same customer in again.
const customerSessions = new Map<string, ReturnType<typeof signInCustomer>>();
function customerApi(baseUrl: string) {
  if (!customerSessions.has(baseUrl)) {
    customerSessions.set(baseUrl, signInCustomer(baseUrl, credentials.user('customer').username, CUSTOMER_PASSWORD));
  }
  return customerSessions.get(baseUrl)!;
}

async function sendCustomOrder(baseUrl: string, description: string) {
  const api = await customerApi(baseUrl);
  const body = new FormData();
  body.set('type', 'custom');
  body.set('lines[0][quantity]', '1');
  body.set('lines[0][description]', description);
  body.set('budget', '300');
  const response = await api('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

/** A wholesale request for `organization`, to be delivered `days` days from today (Damascus). */
async function sendWholesaleRequest(baseUrl: string, organization: string, days: number) {
  const api = await customerApi(baseUrl);
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const body = new FormData();
  body.set('type', 'wholesale');
  body.set('lines[0][quantity]', '30');
  body.set('lines[0][description]', 'Brass key tags');
  body.set('organization[name]', organization);
  body.set('organization[type]', 'hotel');
  body.set('contact[phone]', '0999000111');
  body.set('delivery[city]', 'دمشق');
  body.set('delivery[date]', date);
  const response = await api('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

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

async function statusOnServer(browser, id: number) {
  return browser.evaluate(async (requestId: number) => {
    const response = await fetch(`/api/admin/special-requests/${requestId}`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.request.status;
  }, id);
}

/** The route in the request's panel: each step's name, and whether it is done or current. */
async function routeSteps(browser) {
  return browser.evaluate(() => Array.from(document.querySelectorAll('section[aria-label="حالة الطلب"] ol[aria-label="طريق الطلب"] li')).map((li) => ({
    name: li.textContent.trim(),
    done: li.hasAttribute('data-done'),
    current: li.getAttribute('aria-current') === 'step',
  })));
}

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('once shipped, «شحن» is ticked and «تسليم» is current; a second press right after a stage change does nothing', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const dialog = requestDialog(screen);
  const panel = requestPanel(screen);

  // In the request's panel.
  const panelId = await sendCustomOrder(app.baseUrl, uniqueText('A walnut tray'));
  await openIn('ar', { app, browser });
  await moveOnServer(browser, panelId, 'accept', { price: 200 });
  await app.open(`/special-requests?request=${panelId}`);
  await expect(panel.getByRole('button', 'تم الشحن')).toBeVisible({ timeout: 15_000 });
  // At «قيد التجهيز» a hint says when to press it: preparing has no button of its own.
  await expect(panel.getByText('التالي: جهّز الطلب واشحنه، ثم اضغط «تم الشحن».')).toBeVisible();
  await panel.getByRole('button', 'تم الشحن').tap();
  await dialog.getByRole('button', 'تأكيد الشحن').tap();
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
  // The button that replaces it ignores a press for a moment: a double click stops here.
  await expect(panel.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });
  await panel.getByRole('button', 'تم التسليم').tap();
  await pause(300);
  await expect(dialog).toHaveCount(0);
  expect(await statusOnServer(browser, panelId)).toBe('shipped');
  expect(await routeSteps(browser)).toEqual([
    { name: 'جديد', done: true, current: false },
    { name: 'نتواصل ونسعّر', done: true, current: false },
    { name: 'موافقة العميل', done: true, current: false },
    { name: 'تجهيز', done: true, current: false },
    { name: 'شحن', done: true, current: false },
    { name: 'تسليم', done: false, current: true },
  ]);
  // A moment later the press goes through.
  await pause(1000);
  await panel.getByRole('button', 'تم التسليم').tap();
  await expect(dialog.getByRole('heading', 'تسليم الطلب')).toBeVisible();
  await dialog.getByRole('button', 'إلغاء').tap();

  // On the board's card, where the button changes in place.
  const cardId = await sendCustomOrder(app.baseUrl, uniqueText('A brass lantern'));
  await moveOnServer(browser, cardId, 'accept', { price: 150 });
  await app.open('/special-requests');
  const card = requestCard(browser, main.getByRole('region', 'قيد التنفيذ'), cardId);
  await card.getByRole('button', 'تم الشحن').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'تأكيد الشحن').tap();
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
  await expect(card.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', 'تم التسليم').tap();
  await pause(300);
  await expect(dialog).toHaveCount(0);
  expect(await statusOnServer(browser, cardId)).toBe('shipped');
});

test('one name per status, the conversation button without its number, and buttons and notices that say what happens', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const dialog = requestDialog(screen);
  const panel = requestPanel(screen);
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A mosaic side table'));
  await openIn('ar', { app, browser });
  // The card and the panel name a state with the same words.
  await expect(requestCard(browser, main.getByRole('region', 'بانتظارنا'), id)).toContainText('جديد', { timeout: 15_000 });
  await moveOnServer(browser, id, 'quote', { price: 320 });

  // Under «بانتظار العميل» the column names the state; the card says which price it waits on.
  await app.open('/special-requests');
  const card = requestCard(browser, main.getByRole('region', 'بانتظار العميل'), id);
  await expect(card).toContainText('السعر المرسل $320', { timeout: 15_000 });
  await expect(card).not.toContainText('بانتظار موافقة العميل');
  await openRequest(screen, card);
  await expect(panel).toContainText('بانتظار موافقة العميل');

  // The customer's label stays; the staff line adds that the price reached them.
  await expect(panel).toContainText('يراه العميل في «طلباتي»: بانتظار الموافقة، وقد وصله السعر في الرسائل');

  // The conversation button names no conversation number.
  const messages = panel.getByRole('region', 'التواصل مع العميل').getByRole('button', /^فتح المحادثة/);
  await expect(messages).toBeVisible();
  await expect(messages).not.toContainText('#');

  // The accept dialog's button repeats what the title says.
  await panel.getByRole('button', 'العميل وافق').tap();
  await expect(dialog.getByRole('heading', 'العميل وافق على السعر')).toBeVisible();
  await expect(dialog.getByRole('button', 'قبول الطلب')).toHaveCount(0);
  await dialog.getByRole('button', 'تأكيد: العميل وافق').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  // Delivered: the notices say it left the board, not that the log holds only finished requests.
  await moveOnServer(browser, id, 'advance', { status: 'shipped' });
  await browser.reload();
  await pause(1100);
  await panel.getByRole('button', 'تم التسليم').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'تأكيد التسليم').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(panel).toContainText('يظهر قبض المبلغ في السجلّ', { timeout: 15_000 });
  const toast = screen.getByRole('alert').filter({ hasText: `#${id}` }).first();
  await expect(toast).toContainText('خرج من اللوحة');
  await expect(toast).not.toContainText('إلى السجلّ');

  // The log's two rows for this request read apart at a glance.
  await panel.getByRole('button', 'فتح السجلّ').tap();
  const rows = requestRows(browser, main, id);
  await expect(rows.filter({ hasText: 'قُبل الطلب' })).toContainText('$320', { timeout: 15_000 });
  await expect(rows.filter({ hasText: 'قُبض عند التسليم' })).toContainText('$320');
  // The API carries the agreed price on the acceptance row too.
  const amounts = await browser.evaluate(async (requestId: number) => {
    const response = await fetch('/api/admin/special-requests/log', { headers: { Accept: 'application/json' } });
    return (await response.json()).data.rows.filter((row) => row.request.id === requestId).map((row) => `${row.event}:${row.amount}`);
  }, id);
  expect(amounts.sort()).toEqual(['collected:320', 'decided:320']);
});

test('a reject, close or cancel notice says the request left the board, not that it moved into the log', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const dialog = requestDialog(screen);
  const panel = requestPanel(screen);
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A carved mirror frame'));
  await openIn('ar', { app, browser }, `/special-requests?request=${id}`);
  await panel.getByRole('button', 'رفض الطلب').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'رفض الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(panel).toContainText('مرفوض', { timeout: 15_000 });
  const toast = screen.getByRole('alert').filter({ hasText: `#${id}` }).first();
  await expect(toast).toContainText('خرج من اللوحة');
  await expect(toast).not.toContainText('إلى السجلّ');
  await expect(panel).toContainText('انتهت دون تنفيذ');
  await expect(panel).not.toContainText('الطلب الآن في السجلّ');
});

// Overdue (red) needs a date in the past, which neither the form nor the e2e browser's clock
// can give; the fix pass's captures show it with a moved clock instead.
test('the delivery date of a wholesale request is amber within two days and plain further out', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const soonId = await sendWholesaleRequest(app.baseUrl, uniqueText('فندق قريب'), 1);
  const laterId = await sendWholesaleRequest(app.baseUrl, uniqueText('فندق بعيد'), 5);
  const panel = requestPanel(screen);
  const colour = (words: string) => browser.evaluate((text: string) => {
    const flag = [...document.querySelectorAll('[data-testid="request-panel"] article span')].find((part) => part.textContent.trim() === text);
    return flag ? getComputedStyle(flag).color : null;
  }, words);
  await openIn('ar', { app, browser }, `/special-requests?request=${soonId}`);
  await expect(panel.getByText('التسليم غداً')).toBeVisible({ timeout: 15_000 });
  const soon = await colour('التسليم غداً');
  await app.open(`/special-requests?request=${laterId}`);
  await expect(panel.getByText('التسليم بعد 5 أيام')).toBeVisible({ timeout: 15_000 });
  const later = await colour('التسليم بعد 5 أيام');
  expect(soon).toBeTruthy();
  expect(later).toBeTruthy();
  expect(later).not.toBe(soon);
});

test('the phone lanes are named formally, and the sidebar badge says what it counts', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openIn('ar', { app, browser }, '/special-requests', 390);
  const main = screen.getByRole('main');
  await expect(main.getByRole('tablist', 'لمن الدور الآن؟')).toBeVisible({ timeout: 15_000 });
  await openIn('en', { app, browser }, '/special-requests', 390);
  await expect(main.getByRole('tablist', 'Whose turn')).toBeVisible({ timeout: 15_000 });

  // The badge counts new or unread requests; its description and tooltip say so.
  await openIn('ar', { app, browser });
  await expect(main.getByRole('region', 'بانتظارنا')).toBeVisible({ timeout: 15_000 });
  const badge = await browser.evaluate(() => {
    const link = document.querySelector('nav[aria-label="القائمة الرئيسية"] a[aria-label="الطلبات المخصصة والجملة"]');
    const described = link?.getAttribute('aria-describedby');
    return {
      description: described ? document.getElementById(described)?.textContent.trim() : null,
      title: link?.querySelector('[title]')?.getAttribute('title') ?? null,
    };
  });
  expect(badge.description).toMatch(/^جديدة أو غير مقروءة: \d+$/);
  expect(badge.title).toBe(badge.description);
});

// Second employee test (13 Dec 2026): a request that has left the board says so and leads to the log, one opened
// from the log does not offer the log again, and a staff line read as if a price was sent.
test('a request opens beside the board or the log, and before pricing the staff line says no price was sent', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const panel = requestPanel(screen);
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A carved cedar box'));

  // Before any price the customer's label says that none reached them.
  await openIn('ar', { app, browser }, `/special-requests?request=${id}`);
  await expect(panel).toContainText('يراه العميل في «طلباتي»: بانتظار الموافقة (لم يصله سعر بعد)', { timeout: 15_000 });

  // Rejected, it has left the board: the panel says where it shows and opens the log.
  await moveOnServer(browser, id, 'reject');
  await browser.reload();
  await expect(panel).toContainText('انتهت دون تنفيذ', { timeout: 15_000 });
  await panel.getByRole('button', 'فتح السجلّ').tap();
  await expect(panel).toHaveCount(0);

  // Opened from the log, it does not offer the log again, and closing leaves the log where it was.
  const row = requestRows(browser, main, id);
  await openRequest(screen, row);
  await expect(panel).toContainText('مرفوض', { timeout: 15_000 });
  await expect(panel.getByRole('button', 'فتح السجلّ')).toHaveCount(0);
  await closeRequest(screen);
  await expect(panel).toHaveCount(0);
  await expect(row).toBeVisible();
});

// Round 5 (owner, 13 Dec 2026): no repeated account phone, a bigger product picture that
// opens larger, the email and phone always left to right on the left, and no route line on
// the board.

/** A custom order for the seeded «Damascus Lantern», which has a picture. */
async function sendLanternOrder(baseUrl: string, browser) {
  const productId = await browser.evaluate(async () => {
    const body = await (await fetch('/api/admin/products', { headers: { Accept: 'application/json' } })).json();
    const find = (value) => {
      if (Array.isArray(value)) for (const item of value) { const hit = find(item); if (hit) return hit; }
      else if (value && typeof value === 'object') {
        if (value.name === 'Damascus Lantern' && value.id) return value.id;
        for (const item of Object.values(value)) { const hit = find(item); if (hit) return hit; }
      }
      return null;
    };
    return find(body);
  });
  expect(productId).toBeTruthy();
  const api = await customerApi(baseUrl);
  const body = new FormData();
  body.set('type', 'custom');
  body.set('lines[0][product_id]', String(productId));
  body.set('lines[0][quantity]', '1');
  body.set('lines[0][description]', uniqueText('With a brass finish'));
  body.set('budget', '200');
  const response = await api('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

test('a request shows the account phone once, in the contact block', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  await openIn('ar', { app, browser });
  const id = await sendLanternOrder(app.baseUrl, browser);
  await app.open(`/special-requests?request=${id}`);
  const details = requestPanel(screen).getByRole('region', 'تفاصيل الطلب');
  await expect(details).toContainText('الميزانية', { timeout: 15_000 });
  // The contact block has the phone; the facts no longer repeat it.
  await expect(details).not.toContainText('هاتف الحساب');
  await expect(requestPanel(screen).getByRole('region', 'التواصل مع العميل').getByRole('link', /^\d{10}$/)).toBeVisible();
});

test('a requested product\'s picture is bigger and opens larger', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const panel = requestPanel(screen);
  await openIn('ar', { app, browser });
  const id = await sendLanternOrder(app.baseUrl, browser);
  await app.open(`/special-requests?request=${id}`);

  // The product's picture is a button, clearly bigger than the old 36 px, and opens larger.
  const picture = panel.getByRole('region', 'المنتجات المطلوبة').getByRole('button', 'تكبير صورة Damascus Lantern');
  await expect(picture).toBeVisible({ timeout: 15_000 });
  const size = await browser.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((el) => el.getAttribute('aria-label') === 'تكبير صورة Damascus Lantern');
    const box = button?.getBoundingClientRect();
    return box ? Math.min(box.width, box.height) : 0;
  });
  expect(size).toBeGreaterThanOrEqual(64);
  await picture.tap();
  const viewer = screen.getByRole('dialog', 'Damascus Lantern');
  await expect(viewer.getByRole('img', 'Damascus Lantern')).toBeVisible();
  // Escape closes the picture alone: the request stays open, with the focus where it was.
  await browser.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(picture).toBeFocused();
});

// ADR 0039: the name gives the contact rows their direction, the heading and the message button follow the interface.
test('a Latin customer name puts the phone and the email after it, left to right, in both languages', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A small inlaid mirror'));
  const contact = () => browser.evaluate(() => {
    const section = document.querySelector('section[aria-labelledby="request-contact"]');
    const name = section?.querySelector('strong');
    if (!section || !name) throw new Error('Missing customer contact');
    const left = name.parentElement!.getBoundingClientRect().left;
    const nameBox = name.getBoundingClientRect();
    return {
      name: name.textContent,
      nameOffset: nameBox.left - left,
      heading: getComputedStyle(section.querySelector('h3')!).direction,
      action: getComputedStyle(section.querySelector('button')!).direction,
      links: Array.from(section.querySelectorAll('a[href^="mailto:"], a[href^="tel:"]')).map((link) => {
        const icon = link.querySelector('svg')!.getBoundingClientRect();
        const value = link.querySelector('bdi')!;
        return {
          // On the name's line it comes after the name; on a line of its own it starts where the name does.
          afterName: icon.left >= nameBox.right || (icon.top >= nameBox.bottom && icon.left - left >= -1),
          iconBeforeValue: icon.right <= value.getBoundingClientRect().left,
          direction: getComputedStyle(value).direction,
        };
      }),
    };
  });
  for (const [language, width] of [['ar', 1440], ['en', 1440], ['ar', 390]] as const) {
    await openIn(language, { app, browser }, `/special-requests?request=${id}`, width);
    await expect(requestPanel(screen)).toBeVisible({ timeout: 15_000 });
    const block = await contact();
    expect(block.name).toBe('Rama Ali');
    expect(Math.abs(block.nameOffset)).toBeLessThanOrEqual(1);
    expect(block.heading).toBe(language === 'ar' ? 'rtl' : 'ltr');
    expect(block.action).toBe(block.heading);
    expect(block.links).toEqual([
      { afterName: true, iconBeforeValue: true, direction: 'ltr' },
      { afterName: true, iconBeforeValue: true, direction: 'ltr' },
    ]);
  }
});

test('the board has no route line', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openIn('ar', { app, browser });
  const main = screen.getByRole('main');
  await expect(main.getByRole('region', 'بانتظارنا')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('list', 'طريق الطلب')).toHaveCount(0);
  await expect(main).not.toContainText('جديد › نتواصل');
});

// Round 5 (owner, 13 Dec 2026): the log is on the server's figures. Its second money figure is what is still to
// collect: every accepted request not yet delivered or cancelled, as of today, the same on every period.

/** The log's figures: each one's name, value and the note under it. */
async function logFigures(browser) {
  return browser.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('section[aria-label="السجلّ"] > dl > div'))
    .map((box) => [box.querySelector('dt').textContent.trim(), {
      value: box.querySelector('dd').textContent.trim(),
      note: box.querySelector('dd + *')?.textContent.trim() ?? null,
    }])));
}

async function logApi(browser, period?: string) {
  return browser.evaluate(async (key: string | null) => {
    const query = key ? `?period=${encodeURIComponent(key)}` : '';
    return (await (await fetch(`/api/admin/special-requests/log${query}`, { headers: { Accept: 'application/json' } })).json()).data;
  }, period ?? null);
}

const money = (value: number) => `$${Number(value).toLocaleString('en-US')}`;

test('the log shows what the period collected, what is still to collect as of today, and the period\'s counts', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const delivered = await sendCustomOrder(app.baseUrl, uniqueText('A walnut jewellery box'));
  const waiting = await sendCustomOrder(app.baseUrl, uniqueText('A brass coffee grinder'));
  await openIn('ar', { app, browser });
  await moveOnServer(browser, delivered, 'accept', { price: 300 });
  await moveOnServer(browser, delivered, 'advance', { status: 'shipped' });
  await moveOnServer(browser, delivered, 'advance', { status: 'completed', amount: 280 });
  await moveOnServer(browser, waiting, 'accept', { price: 500 });
  const api = await logApi(browser);
  expect(api.pending.count).toBeGreaterThanOrEqual(1);
  expect(api.totals.collected_count).toBeGreaterThanOrEqual(1);

  await app.open('/special-requests?view=log');
  const log = main.getByRole('region', 'السجلّ');
  await expect(log.getByRole('term').filter({ hasText: 'بانتظار القبض' })).toBeVisible({ timeout: 15_000 });
  const figures = await logFigures(browser);
  expect(figures['المقبوض في الفترة'].value).toBe(money(api.totals.collected));
  expect(figures['المقبوض في الفترة'].note).toMatch(/^من تسليم /);
  expect(figures['بانتظار القبض']).toEqual({ value: money(api.pending.amount), note: 'حتى اليوم، ويُقبض عند التسليم' });
  expect(Object.fromEntries(['مقبولة', 'مرفوضة', 'مغلقة', 'ملغاة'].map((name) => [name, figures[name].value]))).toEqual({
    'مقبولة': String(api.totals.accepted), 'مرفوضة': String(api.totals.rejected), 'مغلقة': String(api.totals.closed), 'ملغاة': String(api.totals.cancelled),
  });
  // The earlier wordings are gone.
  for (const gone of ['المتفق عليه لما قُبل', 'قبضنا', 'قبلنا', 'لم يُقبض بعد', 'بقيمة', 'يسرد السجلّ']) {
    await expect(log).not.toContainText(gone);
  }
  // The footer is the period's collected figure.
  await expect(log.getByRole('row', /^مجموع المقبوض في الفترة/)).toContainText(money(api.totals.collected));

  // A row says what happened, with the amount, and opens its request beside the log.
  const accepted = requestRows(browser, main, waiting).filter({ hasText: 'قُبل الطلب' });
  await expect(requestRows(browser, main, delivered).filter({ hasText: 'قُبض عند التسليم' })).toContainText('$280');
  await expect(requestRows(browser, main, delivered).filter({ hasText: 'قُبل الطلب' })).toContainText('$300');
  await expect(accepted).toContainText('$500');
  await expect(accepted).toContainText('A brass coffee grinder');
  await expect(await openRequest(screen, accepted)).toContainText('قيد التجهيز', { timeout: 15_000 });
  await closeRequest(screen);
  // The arrows go down the log as it stands: from its first row there is nothing before.
  await openRequest(screen, log.getByRole('table').first().getByRole('rowheader').first());
  await expect(requestPanel(screen)).toContainText(/1 \/ \d+/);
  await expect(requestPanel(screen).getByRole('button', 'الطلب السابق')).toHaveAttribute('aria-disabled', 'true');
  await closeRequest(screen);

  // Another period has its own collected figure and the same figure still to collect.
  const previous = await logApi(browser, api.period.previous);
  await app.open(`/special-requests?view=log&period=${api.period.previous}`);
  await expect.poll(async () => (await logFigures(browser))['المقبوض في الفترة']?.value, { timeout: 15_000 }).toBe(money(previous.totals.collected));
  expect((await logFigures(browser))['بانتظار القبض']).toEqual({ value: money(api.pending.amount), note: 'حتى اليوم، ويُقبض عند التسليم' });
  // And so has the current week.
  await app.open('/special-requests?view=log');
  await expect(log.getByRole('term').filter({ hasText: 'بانتظار القبض' })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('radio', 'أسبوع').tap();
  // The arrow keys change the period too, in reading order.
  await browser.keyboard.press('ArrowLeft');
  await expect(main.getByRole('radio', 'شهر')).toBeChecked();
  await browser.keyboard.press('ArrowRight');
  await expect(main.getByRole('radio', 'أسبوع')).toBeChecked();
  const week = await logApi(browser, (await browser.evaluate(() => new URL(location.href).searchParams.get('period'))) ?? undefined);
  expect(week.period.unit).toBe('week');
  await expect.poll(async () => (await logFigures(browser))['المقبوض في الفترة']?.value, { timeout: 15_000 }).toBe(money(week.totals.collected));
  expect((await logFigures(browser))['بانتظار القبض']).toEqual({ value: money(api.pending.amount), note: 'حتى اليوم، ويُقبض عند التسليم' });
});

// The board's type filter (owner, 13 Dec 2026): round 3's segmented look again, where it is
// now, beside the search field, and exactly as tall as it.
for (const width of [1866, 1440]) {
  test(`the type filter is as tall as the search field beside it, at ${width}`, { session: 'admin' }, async ({ app, browser, screen }) => {
    if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
    await openIn('ar', { app, browser }, '/special-requests', width);
    const types = screen.getByRole('main').getByRole('group', 'نوع الطلب');
    await expect(types.getByRole('button', /^كل الطلبات/)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
    const boxes = await browser.evaluate(() => {
      const filter = document.querySelector('[role="group"][aria-label="نوع الطلب"]').getBoundingClientRect();
      const search = document.querySelector('input[type="search"][aria-label="بحث في الطلبات"]').getBoundingClientRect();
      return { filter: filter.height, search: search.height, filterMiddle: filter.top + filter.height / 2, searchMiddle: search.top + search.height / 2 };
    });
    expect(Math.abs(boxes.filter - boxes.search), `filter ${boxes.filter} px, search ${boxes.search} px`).toBeLessThanOrEqual(1);
    // Side by side, on one line.
    expect(Math.abs(boxes.filterMiddle - boxes.searchMiddle)).toBeLessThanOrEqual(1);
  });
}
