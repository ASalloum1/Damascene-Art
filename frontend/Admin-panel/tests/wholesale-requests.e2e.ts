import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { closeRequest, requestCard, requestPanel } from '../../tests/support/requestsPage.mjs';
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
  await popover.getByRole('button', { name: new RegExp(`طلب جملة جديد \u2066#${id}\u2069 من \u2068${CUSTOMER_NAME}\u2069: \u2068${organization}\u2069`) }).first().tap();

  await expect(browser).toHaveURL(new RegExp(`/special-requests\\?request=${id}$`), { timeout: 15_000 });
  const panel = requestPanel(screen);
  await expect(panel.getByRole('heading', organization)).toBeVisible({ timeout: 15_000 });
  await expect(panel).toContainText(`طلب جملة #${id}`);

  const items = panel.getByRole('region', 'المنتجات المطلوبة').getByRole('listitem');
  await expect(items.filter({ hasText: 'Damascus Lantern' })).toContainText('Dark copper finish for the lobby');
  await expect(items.filter({ hasText: 'Damascus Lantern' })).toContainText('الكمية 40');
  await expect(items.filter({ hasText: 'Copper Tray' })).toContainText('الكمية 25');
  await expect(items.filter({ hasText: 'المجموع' })).toContainText('65');

  const details = panel.getByRole('region', 'تفاصيل الطلب');
  await expect(details).toContainText(`${organization} · فندق`);
  await expect(details).toContainText(CUSTOMER_NAME);
  await expect(details).toContainText('حلب');
  await expect(details).toContainText('$35 للمنتج');
  await expect(details).toContainText('شعار الجهة على المنتجات، بطاقة إهداء مطبوعة');
  // The phone written for this request, once, where the customer is reached.
  await expect(panel.getByRole('region', 'التواصل مع العميل').getByRole('link', PHONE)).toHaveAttribute('href', 'tel:+963944123456');
  await expect(panel.getByRole('link', PHONE)).toHaveCount(1);

  // On the board beside it, the card waits on us («بانتظارنا») with the wholesale tag.
  await closeRequest(screen);
  await expect(browser).toHaveURL(/\/special-requests$/);
  const card = requestCard(browser, screen.getByRole('main').getByRole('region', 'بانتظارنا'), id);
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
  const wholesaleCard = requestCard(browser, ours, id);
  // A custom order sent before #258, in the seeded data.
  const customCard = ours.getByRole('article').filter({ hasText: 'Custom handcrafted mirror frame' });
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
