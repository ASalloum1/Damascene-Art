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

async function openArabic({ app, browser }, path = '/') {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?special-requests=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open(path);
}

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
  await expect(main.getByRole('heading', 'الطلبات المخصصة وطلبات الجملة', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('navigation', 'مسار الصفحة').getByText(`طلب مخصص #${id}`)).toBeVisible();
  await expect(main.getByRole('heading', CUSTOMER_NAME, { level: 2 })).toBeVisible();

  const items = main.getByRole('table', 'المنتجات المطلوبة');
  await expect(items.getByRole('row', /Copper Tray/)).toContainText('Engrave the family name in the middle.');
  await expect(items.getByRole('row', /Copper Tray/)).toContainText('2');
  await expect(items.getByRole('row', /^أخرى/)).toContainText(description);
  await expect(items.getByRole('row', /^المجموع/)).toContainText('3');

  const details = main.getByRole('region', 'تفاصيل الطلب');
  await expect(details.getByText('450 $')).toBeVisible();
  await expect(details.getByRole('link', CUSTOMER_PHONE)).toHaveAttribute('href', `tel:${CUSTOMER_PHONE}`);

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

  // Back on the board, the request sits in «جديد», with the custom orders sent before #258.
  await main.getByRole('button', 'العودة إلى اللوحة').tap();
  await expect(browser).toHaveURL(/\/special-requests$/);
  const newColumn = main.getByRole('region', 'جديد');
  await expect(newColumn.getByRole('button', new RegExp(`#${id}`))).toContainText(CUSTOMER_NAME);
  await expect(newColumn.getByRole('button', /Custom handcrafted mirror frame/)).toBeVisible();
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
