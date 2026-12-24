import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';
import { staffXsrfToken } from './support/staffSignIn';
import { logCountOffsets } from './support/logCountCentres.js';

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

/** The request page's route: each step's name, and whether it is done or current. */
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
  const dialog = screen.getByRole('dialog');
  const band = main.getByRole('region', 'حالة الطلب');

  // On the request page.
  const pageId = await sendCustomOrder(app.baseUrl, uniqueText('A walnut tray'));
  await openIn('ar', { app, browser });
  await moveOnServer(browser, pageId, 'accept', { price: 200 });
  await app.open(`/special-requests?request=${pageId}`);
  await expect(band.getByRole('button', 'تم الشحن')).toBeVisible({ timeout: 15_000 });
  // At «قيد التجهيز» a hint says when to press it: preparing has no button of its own.
  await expect(band).toContainText('اضغط بعد تجهيز الطلب وشحنه');
  await band.getByRole('button', 'تم الشحن').tap();
  // The button that replaces it ignores a press for a moment: a double click stops here.
  await expect(band.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });
  await band.getByRole('button', 'تم التسليم').tap();
  await pause(300);
  await expect(dialog).toHaveCount(0);
  expect(await statusOnServer(browser, pageId)).toBe('shipped');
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
  await band.getByRole('button', 'تم التسليم').tap();
  await expect(dialog.getByRole('heading', 'تسليم الطلب')).toBeVisible();
  await dialog.getByRole('button', 'إلغاء').tap();

  // On the board's card, where the button changes in place.
  const description = uniqueText('A brass lantern');
  const cardId = await sendCustomOrder(app.baseUrl, description);
  await moveOnServer(browser, cardId, 'accept', { price: 150 });
  await app.open('/special-requests');
  const card = main.getByRole('region', 'قيد التنفيذ').getByRole('article').filter({ hasText: description });
  await card.getByRole('button', 'تم الشحن').tap({ timeout: 15_000 });
  await expect(card.getByRole('button', 'تم التسليم')).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', 'تم التسليم').tap();
  await pause(300);
  await expect(dialog).toHaveCount(0);
  expect(await statusOnServer(browser, cardId)).toBe('shipped');
});

test('one name per status, the conversation button without its number, and buttons and notices that say what happens', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');
  const band = main.getByRole('region', 'حالة الطلب');
  const description = uniqueText('A mosaic side table');
  const id = await sendCustomOrder(app.baseUrl, description);
  await openIn('ar', { app, browser });
  await moveOnServer(browser, id, 'quote', { price: 320 });

  // The board's badge and the request page's badge say the same.
  await app.open('/special-requests');
  const card = main.getByRole('region', 'بانتظار العميل').getByRole('article').filter({ hasText: description });
  await expect(card).toContainText('بانتظار موافقة العميل', { timeout: 15_000 });
  const cardBadge = await browser.evaluate((text: string) => {
    const article = Array.from(document.querySelectorAll('[data-board] article')).find((el) => el.textContent.includes(text));
    return article?.querySelector('[data-status]')?.textContent.trim();
  }, description);
  await app.open(`/special-requests?request=${id}`);
  await expect(band).toBeVisible({ timeout: 15_000 });
  const pageBadge = await browser.evaluate(() => document.querySelector('header [data-status]')?.textContent.trim());
  expect(cardBadge).toBe('بانتظار موافقة العميل');
  expect(pageBadge).toBe(cardBadge);

  // The customer's label stays; the staff line adds that the price reached them.
  await expect(band).toContainText('يراه العميل في «طلباتي»: بانتظار الموافقة، وقد وصله السعر في الرسائل');

  // The conversation button names no conversation number.
  const contact = main.getByRole('region', 'التواصل مع العميل');
  const messages = contact.getByRole('button', /^فتح الرسائل مع العميل/);
  await expect(messages).toBeVisible();
  await expect(messages).not.toContainText('#');

  // The accept dialog's button repeats what the title says.
  await band.getByRole('button', 'العميل وافق').tap();
  await expect(dialog.getByRole('heading', 'العميل وافق على السعر')).toBeVisible();
  await expect(dialog.getByRole('button', 'قبول الطلب')).toHaveCount(0);
  await dialog.getByRole('button', 'تأكيد: العميل وافق').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  // Delivered: the notices say it left the board, not that the log holds only finished requests.
  await moveOnServer(browser, id, 'advance', { status: 'shipped' });
  await browser.reload();
  await pause(1100);
  await band.getByRole('button', 'تم التسليم').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'تأكيد التسليم').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(band).toContainText('سُلّم الطلب', { timeout: 15_000 });
  const toast = screen.getByRole('alert').filter({ hasText: `#${id}` }).first();
  await expect(toast).toContainText('خرج من اللوحة');
  await expect(toast).not.toContainText('إلى السجلّ');
  await expect(band).not.toContainText('الطلب الآن في السجلّ');

  // The log's two rows for this request read apart at a glance.
  await band.getByRole('button', 'فتح السجلّ').tap();
  const log = main.getByRole('region', 'السجلّ');
  const rows = log.getByRole('listitem').filter({ hasText: `#${id}` });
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
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');
  const band = main.getByRole('region', 'حالة الطلب');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A carved mirror frame'));
  await openIn('ar', { app, browser }, `/special-requests?request=${id}`);
  await expect(band).not.toContainText('ينقله إلى السجلّ', { timeout: 15_000 });
  await band.getByRole('button', 'رفض الطلب').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'رفض الطلب').tap();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(band).toContainText('رُفض الطلب', { timeout: 15_000 });
  const toast = screen.getByRole('alert').filter({ hasText: `#${id}` }).first();
  await expect(toast).toContainText('خرج من اللوحة');
  await expect(toast).not.toContainText('إلى السجلّ');
  await expect(band).toContainText('انتهت دون تنفيذ');
  await expect(band).not.toContainText('الطلب الآن في السجلّ');
});

// Overdue (red) needs a date in the past, which neither the form nor the e2e browser's clock
// can give; the fix pass's captures show it with a moved clock instead.
test('the delivery pill is amber within two days and plain further out', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const soonId = await sendWholesaleRequest(app.baseUrl, uniqueText('فندق قريب'), 1);
  const laterId = await sendWholesaleRequest(app.baseUrl, uniqueText('فندق بعيد'), 5);
  const band = screen.getByRole('main').getByRole('region', 'حالة الطلب');
  /** The request page header's delivery pill: its tone (or `plain`) and its background. */
  const pill = () => browser.evaluate(() => {
    const found = Array.from(document.querySelectorAll('header span')).find((el) => /^التسليم/.test(el.textContent.trim()));
    return found ? { tone: found.getAttribute('data-tone') ?? 'plain', background: getComputedStyle(found).backgroundColor } : null;
  });
  await openIn('ar', { app, browser }, `/special-requests?request=${soonId}`);
  await expect(band).toBeVisible({ timeout: 15_000 });
  const soon = await pill();
  expect(soon?.tone).toBe('soon');
  await app.open(`/special-requests?request=${laterId}`);
  await expect(band).toBeVisible({ timeout: 15_000 });
  const later = await pill();
  expect(later?.tone).toBe('plain');
  // The tone shows: amber and plain are different colours.
  expect(later?.background).not.toBe(soon?.background);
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

// Second employee test (13 Dec 2026): «العودة إلى اللوحة» on a request that had left the board,
// «فتح السجلّ» on a page opened from the log, and a staff line that read as if a price was sent.
test('a request page says where back leads, and before pricing the staff line says no price was sent', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  const band = main.getByRole('region', 'حالة الطلب');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A carved cedar box'));

  // On the board, before any price: back leads to the board, and the customer's label says
  // no price reached them yet.
  await openIn('ar', { app, browser }, `/special-requests?request=${id}`);
  await expect(band).toContainText('يراه العميل في «طلباتي»: بانتظار الموافقة (لم يصله سعر بعد)', { timeout: 15_000 });
  await expect(main.getByRole('button', 'العودة إلى اللوحة')).toBeVisible();

  // Rejected, it has left the board: back is neutral, and the page links to the log.
  await moveOnServer(browser, id, 'reject');
  await browser.reload();
  await expect(band).toContainText('انتهت دون تنفيذ', { timeout: 15_000 });
  await expect(main.getByRole('button', 'رجوع')).toBeVisible();
  await expect(main.getByRole('button', 'العودة إلى اللوحة')).toHaveCount(0);
  await band.getByRole('button', 'فتح السجلّ').tap();

  // Opened from the log: back leads to the log, and the page does not offer the log again.
  const log = main.getByRole('region', 'السجلّ');
  await log.getByRole('listitem').filter({ hasText: `#${id}` }).getByRole('button', new RegExp(`#${id}`)).tap({ timeout: 15_000 });
  await expect(band).toContainText('انتهت دون تنفيذ', { timeout: 15_000 });
  await expect(main.getByRole('button', 'العودة إلى السجلّ')).toBeVisible();
  await expect(band.getByRole('button', 'فتح السجلّ')).toHaveCount(0);
  await main.getByRole('button', 'العودة إلى السجلّ').tap();
  await expect(log).toBeVisible({ timeout: 15_000 });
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

test('a request page shows the account phone once, in the contact block', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  await openIn('ar', { app, browser });
  const id = await sendLanternOrder(app.baseUrl, browser);
  await app.open(`/special-requests?request=${id}`);
  const details = main.getByRole('region', 'تفاصيل الطلب');
  await expect(details).toContainText('الميزانية', { timeout: 15_000 });
  // The contact block has the phone; the facts no longer repeat it.
  await expect(details).not.toContainText('هاتف الحساب');
  await expect(main.getByRole('region', 'التواصل مع العميل').getByRole('link', /^\d{10}$/)).toBeVisible();
});

test('a requested product\'s picture is bigger and opens larger', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  await openIn('ar', { app, browser });
  const id = await sendLanternOrder(app.baseUrl, browser);
  await app.open(`/special-requests?request=${id}`);

  // The product's picture is a button, clearly bigger than the old 36 px, and opens larger.
  const products = main.getByRole('region', 'المنتجات المطلوبة');
  const picture = products.getByRole('button', 'تكبير صورة Damascus Lantern');
  await expect(picture).toBeVisible();
  const size = await browser.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((el) => el.getAttribute('aria-label') === 'تكبير صورة Damascus Lantern');
    const box = button?.getBoundingClientRect();
    return box ? Math.min(box.width, box.height) : 0;
  });
  expect(size).toBeGreaterThanOrEqual(64);
  await picture.tap();
  const viewer = screen.getByRole('dialog');
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('img', 'Damascus Lantern')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
});

test('a Latin customer name aligns all contact rows and their icons to the left in both languages', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const id = await sendCustomOrder(app.baseUrl, uniqueText('A small inlaid mirror'));
  const contact = () => browser.evaluate(() => {
    const section = document.querySelector('section[aria-labelledby="rq-contact"]');
    const name = section?.querySelector('strong');
    if (!section || !name) throw new Error('Missing customer contact');
    const links = Array.from(section.querySelectorAll('a[href^="mailto:"], a[href^="tel:"]'));
    const style = getComputedStyle(section);
    const box = section.getBoundingClientRect();
    const left = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const range = document.createRange();
    range.selectNodeContents(name);
    return {
      name: name.textContent,
      nameOffset: range.getBoundingClientRect().left - left,
      heading: getComputedStyle(section.querySelector('h3')!).direction,
      action: getComputedStyle(section.querySelector('button')!).direction,
      links: links.map((link) => {
        const icon = link.querySelector('svg')!.getBoundingClientRect();
        const value = link.querySelector('bdi')!;
        return {
          iconOffset: icon.left - left,
          iconBeforeValue: icon.right <= value.getBoundingClientRect().left,
          direction: getComputedStyle(value).direction,
        };
      }),
    };
  });
  for (const language of ['ar', 'en'] as const) {
    await openIn(language, { app, browser }, `/special-requests?request=${id}`);
    await expect(screen.getByRole('main').getByRole('region', language === 'ar' ? 'حالة الطلب' : 'Request status')).toBeVisible({ timeout: 15_000 });
    const block = await contact();
    expect(block.name).toBe('Rama Ali');
    expect(Math.abs(block.nameOffset)).toBeLessThanOrEqual(1);
    expect(block.heading).toBe(language === 'ar' ? 'rtl' : 'ltr');
    expect(block.action).toBe(block.heading);
    expect(block.links.length).toBe(2);
    for (const link of block.links) {
      expect(Math.abs(link.iconOffset)).toBeLessThanOrEqual(1);
      expect(link.iconBeforeValue).toBe(true);
      expect(link.direction).toBe('ltr');
    }
  }
});

test('the board has no route line', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openIn('ar', { app, browser });
  const main = screen.getByRole('main');
  await expect(main.getByRole('region', 'بانتظارنا')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('list', 'طريق الطلب')).toHaveCount(0);
  await expect(main).not.toContainText('جديد › نتواصل');
});

// Round 5 (owner, 13 Dec 2026): the log is round 3's L2 again (two figure groups, card rows),
// on the server's figures. Its second money box is what is still to collect: every accepted
// request not yet delivered or cancelled, as of today, the same on every period.

/** The log header's figures: each box's label, value and the note under it. */
async function logFigures(browser) {
  return browser.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('section[aria-label="السجلّ"] header dl > div'))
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
  expect(await logFigures(browser)).toEqual({
    'المقبوض في الفترة': { value: money(api.totals.collected), note: `الطلبات المسلَّمة: ${api.totals.collected_count}` },
    'بانتظار القبض': { value: money(api.pending.amount), note: 'يُقبض عند التسليم' },
    'مقبولة': { value: String(api.totals.accepted), note: null },
    'مرفوضة': { value: String(api.totals.rejected), note: null },
    'مغلقة': { value: String(api.totals.closed), note: null },
    'ملغاة': { value: String(api.totals.cancelled), note: null },
  });
  // The earlier wordings are gone.
  for (const gone of ['المتفق عليه لما قُبل', 'قبضنا', 'قبلنا', 'لم يُقبض بعد', 'بقيمة', 'يسرد السجلّ']) {
    await expect(log).not.toContainText(gone);
  }
  // The footer is the period's collected figure.
  const footer = await browser.evaluate(() => Array.from(document.querySelectorAll('section[aria-label="السجلّ"] p'))
    .map((p) => p.textContent.trim()).find((text) => text.startsWith('مجموع المقبوض في الفترة')) ?? null);
  expect(footer).toBe(`مجموع المقبوض في الفترة${money(api.totals.collected)}`);

  // Card rows: what happened, in L2's words, with the amount; a card opens its request.
  const rows = log.getByRole('listitem');
  await expect(rows.filter({ hasText: `#${delivered}` }).filter({ hasText: 'قُبض عند التسليم' })).toContainText('$280');
  await expect(rows.filter({ hasText: `#${delivered}` }).filter({ hasText: 'قُبل الطلب' })).toContainText('$300');
  await expect(rows.filter({ hasText: `#${waiting}` }).filter({ hasText: 'قُبل الطلب' })).toContainText('$500');
  await expect(rows.filter({ hasText: `#${waiting}` }).filter({ hasText: 'قُبل الطلب' })).toContainText('A brass coffee grinder');
  await rows.filter({ hasText: `#${waiting}` }).getByRole('button', new RegExp(`#${waiting}`)).tap();
  await expect(main.getByRole('button', 'العودة إلى السجلّ')).toBeVisible({ timeout: 15_000 });

  // Another period has its own collected figure and the same figure still to collect.
  const previous = await logApi(browser, api.period.previous);
  await app.open(`/special-requests?view=log&period=${api.period.previous}`);
  await expect.poll(async () => (await logFigures(browser))['المقبوض في الفترة']?.value, { timeout: 15_000 }).toBe(money(previous.totals.collected));
  expect((await logFigures(browser))['بانتظار القبض']).toEqual({ value: money(api.pending.amount), note: 'يُقبض عند التسليم' });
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
  expect((await logFigures(browser))['بانتظار القبض']).toEqual({ value: money(api.pending.amount), note: 'يُقبض عند التسليم' });
});

// The count boxes (owner, 13 Dec 2026): each label, icon and word, centred across at the top;
// each number in the middle of the space below its label, across and down.
for (const width of [1866, 1440]) {
  test(`the log's count boxes centre their labels at the top and their numbers below them, at ${width}`, { session: 'admin' }, async ({ app, browser, screen }) => {
    if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
    await openIn('ar', { app, browser }, '/special-requests?view=log', width);
    await expect(screen.getByRole('main').getByRole('region', 'السجلّ').getByRole('term').filter({ hasText: 'مقبولة' })).toBeVisible({ timeout: 15_000 });
    await browser.evaluate(() => document.fonts.ready.then(() => true));
    const boxes = await browser.evaluate(logCountOffsets);
    expect(boxes.map((box) => box.label)).toEqual(['مقبولة', 'مرفوضة', 'مغلقة', 'ملغاة']);
    for (const box of boxes) {
      expect(Math.abs(box.labelAcross), `${box.label}: label across ${box.labelAcross}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.numberAcross), `${box.label}: number across ${box.numberAcross}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.numberDown), `${box.label}: number down ${box.numberDown}`).toBeLessThanOrEqual(0.5);
    }
    // The labels stay at the top, all at the same height.
    expect(new Set(boxes.map((box) => box.labelTop)).size).toBe(1);
    expect(boxes[0].labelTop).toBeLessThanOrEqual(12);
  });
}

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
