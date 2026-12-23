import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';

// #259: a wholesale request («طلب جملة») a customer sends reaches the admin's board with
// the wholesale tag and every field the form asks for, and the board's type chips show it
// alone. The request goes in through the customer API (the storefront form has its own
// suite, customer-guest/tests/wholesale-request.e2e.ts). No photo: the custom order's
// suite (special-requests.e2e.ts) covers the board's photo at the size limit.
// customer1 in UserRoleSeeder.
const CUSTOMER_NAME = 'Rama Ali';
const PHONE = '+963 944 123 456';

async function openArabic({ app, browser }, path = '/') {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?special-requests=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open(path);
}

async function sendWholesaleRequest(baseUrl: string, organization: string) {
  const customer = credentials.user('customer');
  const customerApi = await signInCustomer(baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const products = await (await customerApi('/api/customers/products')).json();
  const byName = (name: string) => products.data.products.find((product: { name: string }) => product.name === name);
  const lantern = byName('Damascus Lantern');
  const tray = byName('Copper Tray');
  expect(lantern).toBeTruthy();
  expect(tray).toBeTruthy();

  const body = new FormData();
  body.set('type', 'wholesale');
  body.set('lines[0][product_id]', String(lantern.id));
  body.set('lines[0][quantity]', '40');
  body.set('lines[0][description]', 'Dark copper finish for the lobby');
  body.set('lines[1][product_id]', String(tray.id));
  body.set('lines[1][quantity]', '25');
  body.set('organization[name]', organization);
  body.set('organization[type]', 'hotel');
  body.set('contact[phone]', PHONE);
  body.set('delivery[city]', 'حلب');
  body.set('budget', '35');
  body.set('budget_basis', 'unit');
  body.append('customizations[]', 'logo');
  body.append('customizations[]', 'card');
  const response = await customerApi('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

test('an admin opens a new wholesale request from its notification and sees the wholesale tag and every field', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const organization = `فندق الياسمين ${Date.now()}`;
  const id = await sendWholesaleRequest(app.baseUrl, organization);

  await openArabic({ app, browser });
  await screen.getByRole('button', /^الإشعارات/).tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  // ADR 0039: each name sits in a Unicode isolate.
  await popover.getByRole('button', { name: new RegExp(`طلب جملة جديد #${id} من \u2068${CUSTOMER_NAME}\u2069: \u2068${organization}\u2069`) }).first().tap();

  await expect(browser).toHaveURL(new RegExp(`/special-requests\\?request=${id}$`), { timeout: 15_000 });
  const main = screen.getByRole('main');
  await expect(main.getByRole('navigation', 'مسار الصفحة').getByText(`طلب جملة #${id}`)).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('heading', organization, { level: 2 })).toBeVisible();
  await expect(main.getByText('طلب جملة', { exact: true }).first()).toBeVisible();

  const items = main.getByRole('table', 'المنتجات المطلوبة');
  await expect(items.getByRole('row', /Damascus Lantern/)).toContainText('Dark copper finish for the lobby');
  await expect(items.getByRole('row', /Damascus Lantern/)).toContainText('40');
  await expect(items.getByRole('row', /Copper Tray/)).toContainText('25');
  await expect(items.getByRole('row', /^المجموع/)).toContainText('65');

  const details = main.getByRole('region', 'تفاصيل الطلب');
  await expect(details.getByText(organization)).toBeVisible();
  await expect(details.getByText('فندق', { exact: true })).toBeVisible();
  await expect(details.getByText(CUSTOMER_NAME)).toBeVisible();
  await expect(details.getByRole('link', PHONE)).toHaveAttribute('href', 'tel:+963944123456');
  await expect(details.getByText('حلب')).toBeVisible();
  await expect(details.getByText('$35 للمنتج')).toBeVisible();
  await expect(details.getByText('شعار الجهة على المنتجات')).toBeVisible();
  await expect(details.getByText('بطاقة إهداء مطبوعة')).toBeVisible();

  // Back on the board: the card waits on us («بانتظارنا») with the wholesale tag.
  await main.getByRole('button', 'العودة إلى اللوحة').tap();
  await expect(browser).toHaveURL(/\/special-requests$/);
  const card = main.getByRole('region', 'بانتظارنا').getByRole('button', new RegExp(`#${id}(?!\\d)`));
  await expect(card).toContainText(organization);
  await expect(card).toContainText('جملة');
});

test('the board\'s type chips show the wholesale requests alone, then the custom orders alone', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const organization = `مطعم بيت جدي ${Date.now()}`;
  const id = await sendWholesaleRequest(app.baseUrl, organization);

  await openArabic({ app, browser }, '/special-requests');
  const main = screen.getByRole('main');
  const ours = main.getByRole('region', 'بانتظارنا');
  const wholesaleCard = ours.getByRole('button', new RegExp(`#${id}(?!\\d)`));
  // A custom order sent before #258, in the seeded data.
  const customCard = ours.getByRole('button', /Custom handcrafted mirror frame/);
  await expect(wholesaleCard).toBeVisible({ timeout: 15_000 });
  await expect(customCard).toBeVisible();

  const types = main.getByRole('group', 'نوع الطلب');
  await types.getByRole('button', /^الجملة/).tap();
  await expect(types.getByRole('button', /^الجملة/)).toHaveAttribute('aria-pressed', 'true');
  await expect(wholesaleCard).toBeVisible();
  await expect(customCard).toHaveCount(0);

  await types.getByRole('button', /^المخصصة/).tap();
  await expect(customCard).toBeVisible();
  await expect(wholesaleCard).toHaveCount(0);

  await types.getByRole('button', /^كل الطلبات/).tap();
  await expect(wholesaleCard).toBeVisible();
  await expect(customCard).toBeVisible();
});
