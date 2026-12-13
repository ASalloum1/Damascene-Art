import { readFileSync } from 'node:fs';
import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { signInCustomer } from './support/customerApi.ts';
import { signInStaff } from './support/staffSignIn';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #258: a custom order («طلب مخصص») a customer sends reaches the admin's board, and its
// notification opens that request with every field, the photo and the customer's phone.
// The order goes in through the customer API (the storefront form has its own suite,
// customer-guest/tests/custom-order.e2e.ts); its photo is the largest the rule accepts.
const SOURCE = 'tests/fixtures/gallery-landscape.png';
const PHOTO_BYTES = laravelMaxBytes(10240);
// customer1 in UserRoleSeeder.
const CUSTOMER_NAME = 'Rama Ali';
const CUSTOMER_PHONE = '0999000004';

async function openIn(language: 'ar' | 'en', { app, browser }, path = '/', viewport = { width: 1440, height: 900 }) {
  await browser.setViewport(viewport);
  await app.open(`/?special-requests=${language}`);
  await browser.evaluate((chosen: string) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  }, language);
  await app.open(path);
}

const openArabic = (fixtures, path = '/', viewport = undefined) => openIn('ar', fixtures, path, viewport);

/** Waits up to 15 s for the image with this alt text to finish loading with real pixels. */
async function photoLoaded(browser, alt: string) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const loaded = await browser.evaluate((text: string) => {
      const image = Array.from(document.images).find((candidate) => candidate.alt === text);
      return Boolean(image && image.complete && image.naturalWidth > 0);
    }, alt);
    if (loaded) return true;
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }
  return false;
}

async function sendCustomOrder(baseUrl: string, description: string) {
  const customer = credentials.user('customer');
  const customerApi = await signInCustomer(baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const products = await (await customerApi('/api/customers/products')).json();
  const tray = products.data.products.find((product: { name: string }) => product.name === 'Copper Tray');
  expect(tray).toBeTruthy();

  const photoPath = realSizePhoto(SOURCE, 'admin-custom-order.png', PHOTO_BYTES);
  const body = new FormData();
  body.set('type', 'custom');
  body.set('lines[0][product_id]', String(tray.id));
  body.set('lines[0][quantity]', '2');
  body.set('lines[0][description]', 'Engrave the family name in the middle.');
  body.set('lines[1][quantity]', '1');
  body.set('lines[1][description]', description);
  body.set('budget', '450');
  body.set('photo', new Blob([readFileSync(photoPath)], { type: 'image/png' }), 'admin-custom-order.png');
  const response = await customerApi('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

test('an admin opens a new custom order from its notification and sees every field, the photo and the phone', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const description = `A walnut side table inlaid with white mother-of-pearl ${Date.now()}`;
  const id = await sendCustomOrder(app.baseUrl, description);

  await openArabic({ app, browser });
  await screen.getByRole('button', /^الإشعارات/).tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.getByRole('button', { name: new RegExp(`طلب مخصص جديد #${id} `) }).first().tap();

  await expect(browser).toHaveURL(new RegExp(`/special-requests\\?request=${id}$`), { timeout: 15_000 });
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'الطلبات المخصصة والجملة', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('navigation', 'مسار الصفحة').getByText(`طلب مخصص #${id}`)).toBeVisible();
  await expect(main.getByRole('heading', CUSTOMER_NAME, { level: 2 })).toBeVisible();

  const items = main.getByRole('table', 'المنتجات المطلوبة');
  await expect(items.getByRole('row', /Copper Tray/)).toContainText('Engrave the family name in the middle.');
  await expect(items.getByRole('row', /Copper Tray/)).toContainText('2');
  await expect(items.getByRole('row', /^أخرى/)).toContainText(description);
  await expect(items.getByRole('row', /^المجموع/)).toContainText('3');

  const details = main.getByRole('region', 'تفاصيل الطلب');
  await expect(details.getByText('450 $')).toBeVisible();
  // The account phone shows once, in the contact block (owner, round 5).
  await expect(details.getByRole('link', CUSTOMER_PHONE)).toHaveCount(0);
  await expect(main.getByRole('region', 'التواصل مع الزبون').getByRole('link', CUSTOMER_PHONE)).toHaveAttribute('href', `tel:${CUSTOMER_PHONE}`);

  const photoAlt = `صورة مرجعية أرفقها ${CUSTOMER_NAME}`;
  await expect(main.getByRole('region', 'الصورة المرجعية').getByRole('img', photoAlt)).toBeVisible({ timeout: 15_000 });
  // The stored photo really loads: a broken one is replaced by «تعذّر تحميل الصورة المرجعية».
  expect(await photoLoaded(browser, photoAlt)).toBe(true);
  await expect(main.getByRole('region', 'التواصل مع الزبون').getByRole('link', 'customer1@example.com')).toBeVisible();

  // Opening it marks it read on the server.
  const unread = await browser.evaluate(async (requestId: number) => {
    const response = await fetch(`/api/admin/special-requests/${requestId}`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.request.unread as boolean;
  }, id);
  expect(unread).toBe(false);

  // Back on the board, the request waits on us («بانتظارنا»), with the custom orders sent before
  // #258. Opening it moved it from «جديد» to «قيد المعالجة» (round 4's automatic rule).
  await main.getByRole('button', 'العودة إلى اللوحة').tap();
  await expect(browser).toHaveURL(/\/special-requests$/);
  const ours = main.getByRole('region', 'بانتظارنا');
  const card = ours.getByRole('article').filter({ hasText: `#${id}` });
  await expect(card).toContainText(CUSTOMER_NAME, { timeout: 15_000 });
  await expect(card).toContainText('قيد المعالجة');
  await expect(card).not.toContainText('جديد');
  await expect(ours.getByRole('button', /Custom handcrafted mirror frame/)).toBeVisible();
});

test('the board is in the admin navigation and closed to a branch manager', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openArabic({ app, browser });
  await expect(screen.getByRole('navigation').getByRole('button', /^الطلبات المخصصة والجملة/)).toBeVisible({ timeout: 15_000 });

  // The online manager is covered by AdminSpecialRequestsTest; this suite has the branch manager's login.
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('manager'));
  const status = await browser.evaluate(async () => (await fetch('/api/admin/special-requests', { headers: { Accept: 'application/json' } })).status);
  expect(status).toBe(403);
});

// The API's answers for two custom orders seeded before #258 are rewritten here to one of
// each end, as the backend presents them, so the seeded rows stay open for other tests
// (AdminSpecialRequestsTest covers the stored values; special-request-stages.e2e.ts ends real ones).
const ENDS = {
  'Custom engraved tray': {
    status: 'closed',
    customer_status: 'closed',
    decision: { kind: 'closed', at: '2026-12-08T15:30:00+03:00', price: null, reason: 'قررت الزبونة عدم المتابعة', by: null },
  },
  'Holiday gift basket with custom note': {
    status: 'rejected',
    customer_status: 'rejected',
    decision: { kind: 'rejected', at: null, price: null, reason: null, by: null },
  },
};

async function endTwoRequests(browser) {
  const ids: Record<string, number> = {};
  const rewrite = (request) => {
    const description = Object.keys(ENDS).find((text) => request.items.some((item) => item.description === text));
    if (!description) return request;
    ids[ENDS[description].status] = request.id;
    return { ...request, ...ENDS[description] };
  };
  await browser.route(/\/api\/admin\/special-requests(\/\d+(\/read)?)?(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.data?.requests) body.data.requests = body.data.requests.map(rewrite);
    if (body.data?.request) body.data.request = rewrite(body.data.request);
    await route.fulfill({ status: response.status, json: body });
  });
  return ids;
}

test('«مغلق» and «مرفوض» are separate ends, off the board, in Arabic and English', { session: 'admin' }, async ({ app, browser, screen }) => {
  const ids = await endTwoRequests(browser);
  await openArabic({ app, browser }, '/special-requests');
  const main = screen.getByRole('main');
  await expect(main.getByRole('region', 'بانتظارنا').getByRole('button', /Custom handcrafted mirror frame/)).toBeVisible({ timeout: 15_000 });
  // Both ended: neither is on the board.
  await expect(main.getByRole('button', /Custom engraved tray/)).toHaveCount(0);
  await expect(main.getByRole('button', /Holiday gift basket/)).toHaveCount(0);
  expect(ids.closed).toBeTruthy();
  expect(ids.rejected).toBeTruthy();

  // An open request's band offers the next step, and rejecting and closing as separate buttons
  // (special-request-stages.e2e.ts uses them).
  await main.getByRole('region', 'بانتظارنا').getByRole('button', /Custom handcrafted mirror frame/).tap();
  let band = main.getByRole('region', 'حالة الطلب');
  for (const name of ['أرسل السعر للزبون', 'رفض الطلب', 'إغلاق الطلب']) {
    await expect(band.getByRole('button', name)).toBeEnabled({ timeout: 15_000 });
  }

  // «مغلق»: ended before a decision, in neutral grey, with its date and note, and in the log.
  await app.open(`/special-requests?request=${ids.closed}`);
  await expect(band).toContainText('أُغلق الطلب', { timeout: 15_000 });
  await expect(band).toContainText('أُغلق قبل القرار في');
  await expect(band).toContainText('قررت الزبونة عدم المتابعة');
  await expect(band).toContainText('يراه الزبون «مغلق»');
  await expect(band).toContainText('في السجلّ');
  await expect(band.getByRole('button', 'أرسل السعر للزبون')).toHaveCount(0);
  await expect(band).not.toContainText('رُفض');

  // «مرفوض»: the store declined it; this one has no date and no reason.
  await app.open(`/special-requests?request=${ids.rejected}`);
  await expect(band).toContainText('رُفض الطلب', { timeout: 15_000 });
  await expect(band).toContainText('لم يُكتب سبب للرفض.');
  await expect(band).toContainText('يراه الزبون «مرفوض» في «طلباتي».');
  await expect(band).not.toContainText('أُغلق');

  await openIn('en', { app, browser }, `/special-requests?request=${ids.closed}`);
  band = main.getByRole('region', 'Request status');
  await expect(band).toContainText('Request closed', { timeout: 15_000 });
  await expect(band).toContainText('Closed before a decision on');
  await expect(band).toContainText('قررت الزبونة عدم المتابعة');
  await expect(band).toContainText('The customer sees Closed');
  await app.open(`/special-requests?request=${ids.rejected}`);
  await expect(band).toContainText('Request rejected', { timeout: 15_000 });
  await expect(band).toContainText('No reason was written.');
});

/**
 * The board's three columns as laid out, measured against the board container (not the
 * viewport): their row tops, edges and widths, the container's inner edges, the width of
 * the page's content area (`main`), and any sideways scroll.
 */
async function boardLayout(browser) {
  return browser.evaluate(() => {
    const board = document.querySelector('main [data-board]');
    if (!board) return null;
    const style = getComputedStyle(board);
    const box = board.getBoundingClientRect();
    const lanes = Array.from(board.querySelectorAll(':scope > section'))
      .filter((lane) => getComputedStyle(lane).display !== 'none')
      .map((lane) => lane.getBoundingClientRect());
    return {
      content: Math.round(document.querySelector('main').getBoundingClientRect().width * 100) / 100,
      inner: { left: box.left + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.paddingRight) },
      lanes: lanes.map((rect) => ({ top: Math.round(rect.top), left: rect.left, right: rect.right, width: rect.width })),
      pageScrollsSideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
}

function expectLanesSpanTheBoard(layout, label: string) {
  console.log(`special-requests board, ${label}:`, JSON.stringify(layout));
  expect(layout).toBeTruthy();
  expect(layout.lanes.length).toBe(3);
  expect(new Set(layout.lanes.map((lane) => lane.top)).size).toBe(1);
  const left = Math.min(...layout.lanes.map((lane) => lane.left));
  const right = Math.max(...layout.lanes.map((lane) => lane.right));
  expect(Math.abs(left - layout.inner.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(right - layout.inner.right)).toBeLessThanOrEqual(1);
  const widths = layout.lanes.map((lane) => lane.width);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  expect(layout.pageScrollsSideways).toBe(false);
}

// Round 4 (#245): «بانتظارنا», «بانتظار الزبون» and «قيد التنفيذ» fill the board's width at
// every desktop width, including the owner's (a 1614 px content area); a phone shows one.
test('the three columns span the board at 1280, 1440, 1920 and a 1614 px content area, and a phone shows one', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  for (const width of [1280, 1440, 1920]) {
    await openArabic({ app, browser }, '/special-requests', { width, height: 900 });
    await expect(main.getByRole('region', 'بانتظارنا')).toBeVisible({ timeout: 15_000 });
    expectLanesSpanTheBoard(await boardLayout(browser), `viewport ${width}`);
  }

  // The viewport that leaves the owner's 1614 px content area beside the sidebar.
  const at1920 = await boardLayout(browser);
  const ownerWidth = Math.round(1920 - (at1920.content - 1614));
  await openArabic({ app, browser }, '/special-requests', { width: ownerWidth, height: 1000 });
  await expect(main.getByRole('region', 'بانتظارنا')).toBeVisible({ timeout: 15_000 });
  const owner = await boardLayout(browser);
  expect(Math.abs(owner.content - 1614)).toBeLessThanOrEqual(1);
  expectLanesSpanTheBoard(owner, `viewport ${ownerWidth} (content ${owner.content})`);

  await openArabic({ app, browser }, '/special-requests', { width: 390, height: 844 });
  await expect(main.getByRole('tablist', 'لمن الدور الآن؟')).toBeVisible({ timeout: 15_000 });
  const phone = await boardLayout(browser);
  console.log('special-requests board at 390:', JSON.stringify(phone));
  expect(phone.lanes.length).toBe(1);
  expect(phone.pageScrollsSideways).toBe(false);
});
