import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from './support/staffSignIn';
import { choosePreference } from './support/staffShell.ts';

test('a paired employee can apply and remove a public code on the same live invoice', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/');
  const base = '/api/store-manager/pos/';
  const tab = { tab_id: crypto.randomUUID(), realtime_ready: true };
  const lease = () => browserApi(browser, base + 'draft/lease', 'POST', tab);
  const grant = await browserApi(browser, base + 'pairing-codes', 'POST');
  const response = await fetch(new URL('/api/pos/phone-pairings', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: grant.payload.code, label: 'Scanner' }),
  });
  expect(response.status).toBe(201);
  const { token } = await response.json();
  await browser.evaluate((value) => {
    localStorage.setItem('damascene-phone-scanner-token', value);
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
  }, token);
  await browser.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); });
  await browser.setViewport({ width: 390, height: 844 });
  expect((await lease()).status).toBe(200);
  try {
    await app.open('/store/phone-scanner');
    const panel = screen.getByRole('region', 'Discount Coupon');
    await expect(panel).toBeVisible();
    await panel.getByLabel('Coupon code').fill('COAST5');
    await panel.getByRole('button', 'Apply').tap();
    await expect(panel.getByRole('status')).toContainText('COAST5');
    expect((await lease()).payload.coupon.code).toBe('COAST5');
    await panel.getByRole('button', 'Remove').tap();
    await expect(panel.getByLabel('Coupon code')).toBeEnabled();
    expect((await lease()).payload.coupon).toBeNull();
  } finally {
    await browserApi(browser, base + 'draft/lease', 'DELETE', tab);
  }
});

test('the POS rejects VIP codes, removes the discount, and prints one discounted sale', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const panel = main.getByRole('region', 'كوبون خصم');
  await expect(panel).toBeVisible();
  await main.getByRole('button', 'إضافة Mosaic Mirror').tap();
  const field = panel.getByLabel('رمز الكوبون');
  const apply = panel.getByRole('button', 'تطبيق الكوبون');
  await field.fill('VIP25');
  await apply.tap();
  await expect(panel.getByRole('alert')).toContainText('غير صالح');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('aria-describedby', await panel.getByRole('alert').getAttribute('id'));
  await field.fill('welcome10');
  await apply.tap();
  await expect(panel.getByRole('status')).toContainText('WELCOME10');
  const totals = main.getByRole('region', 'إجمالي الفاتورة');
  await expect(totals).toContainText('$9.50');
  await expect(totals).toContainText('$85.50');
  await expect(totals).toContainText('حسم إجمالي 10%');
  await panel.getByRole('button', 'إزالة الكوبون').tap();
  await expect(field).toBeEnabled();
  await expect(totals).toContainText('$95');
  await expect(totals).not.toContainText('$85.50');
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  const review = screen.getByRole('dialog');
  await review.getByLabel('سعر البيع المتفق عليه لـ Mosaic Mirror').fill('80');
  await review.getByLabel('الإجمالي المتفق عليه').fill('70');
  await review.getByRole('button', 'العودة للتعديل').tap();
  await field.fill('COAST5');
  await expect(panel).toContainText('الكوبون يُلغي الأسعار التي اتفقت عليها.');
  await apply.tap();
  await expect(totals).toContainText('$90');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(panel.getByRole('status')).toContainText('COAST5');
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  // With a coupon the window has no agreed prices, only the money.
  await expect(review.getByLabel('الإجمالي المتفق عليه')).toHaveCount(0);
  await review.getByRole('button', 'تثبيت البيع').tap();
  const receipt = main.getByRole('article', 'فاتورة البيع المؤكد');
  await expect(receipt.getByText('Downtown Damascus', { exact: true })).toBeVisible();
  await expect(receipt.getByText('0112220404', { exact: true })).toHaveAttribute('dir', 'ltr');
  await expect(receipt).toContainText('COAST5');
  await expect(receipt).toContainText('1 × $95');
  await expect(receipt).toContainText('$90');
  await expect(receipt.getByText('يمكن إرجاع المنتجات خلال 3 أيام في الفرع نفسه مع هذه الفاتورة')).toBeVisible();
  await choosePreference(screen, 'اللغة', 'English');
  const englishReceipt = main.getByRole('article', 'Confirmed sale receipt');
  await expect(englishReceipt.getByText('Straight Street, Old Damascus', { exact: true })).toBeVisible();
  await expect(englishReceipt.getByText('Products can be returned within 3 days at the same branch with this invoice.')).toBeVisible();
  await choosePreference(screen, 'Language', 'العربية');
  await main.getByRole('button', 'طباعة الفاتورة').tap();
  await main.getByRole('button', 'بيع جديد').tap();
  await expect(panel.getByLabel('رمز الكوبون')).toHaveValue('');
  await expect(panel.getByRole('status')).toHaveCount(0);
});
