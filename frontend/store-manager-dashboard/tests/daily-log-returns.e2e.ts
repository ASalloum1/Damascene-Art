import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// CustomerActivitySeeder creates this customer's delivered Mosaic Mirror order as sequence 0001.
const ORDER_NUMBER = /ORD-\d{8}-0001/;
const RETURN_RESTOCK = 'إرجاع صالح للبيع';

test('a sellable unit confirmed at the branch appears in its daily log as a return restock', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const branchManager = credentials.user('manager');
  const main = screen.getByRole('main');

  // The branch looks the order up by the number the customer sees on it.
  await app.open('/');
  // The storefront header opens the account menu (#253); its «تسجيل الدخول» item opens the form.
  await screen.getByRole('banner').getByRole('button', 'الدخول قائمة الحساب').tap();
  await screen.getByRole('banner').getByRole('button', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'التنقل الرئيسي')).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', /^طلباتي\s*[0-9]+$/).tap();
  const deliveredOrder = main.getByRole('listitem').filter({ hasText: ORDER_NUMBER });
  await expect(deliveredOrder).toHaveCount(1, { timeout: 10_000 });
  const orderNumber = (await deliveredOrder.getByText(ORDER_NUMBER).textContent()).trim();
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await screen.getByRole('banner').getByRole('button', 'حسابي').tap();
  await main.getByRole('button', 'تسجيل الخروج').tap();

  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(branchManager.username);
  await main.getByLabel('كلمة المرور').fill(branchManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await openFromRail(screen, 'بيع حضوري');
  await main.getByRole('button', 'الإرجاعات والتالف').tap();
  // The shell header names the returns desk; the desk itself has no h1 (approved port, 4f95fc67).
  await expect(screen.getByRole('banner').getByText('الإرجاعات والتالف', { exact: true })).toBeVisible();
  await expect(main.getByRole('navigation', 'أقسام الإرجاع')).toBeVisible();
  // The approved desk (4f95fc67): pick the piece, toggle its condition and decision,
  // confirm the decision, then pay out in the refund window.
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  const firstUnit = main.getByRole('checkbox', 'Mosaic Mirror، القطعة 1');
  await expect(firstUnit).toBeVisible({ timeout: 10_000 });
  await firstUnit.tap();
  await main.getByRole('button', 'سليمة Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('textbox', 'مبلغ الردّ Mosaic Mirror، القطعة 1').fill('0');
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect(main.getByRole('status').filter({ hasText: 'حُفظت مسودة الفحص' })).toContainText('حُفظت مسودة الفحص', { timeout: 10_000 });
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(refund.getByRole('listitem')).toContainText('$0');
  await refund.getByRole('button', 'ردّ المبلغ').tap();
  await expect(refund.getByRole('status').filter({ hasText: 'تم تسجيل الاستلام بلا صرف.' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/^تم تأكيد الإرجاع\. المبلغ المدفوع فعلياً:/)).toBeVisible();
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$0');
  await refund.press('Escape');
  await expect(refund).toHaveCount(0);
  await expect(main.getByLabel('رقم الطلب أو فاتورة بيع الفرع')).toHaveValue('');
  await expect(main.getByRole('heading', 'قطع الطلب ' + orderNumber)).toHaveCount(0);

  await openFromRail(screen, 'السجل اليومي');
  await expect(browser).toHaveURL(/\/store\/daily-log$/);
  const restock = main.getByRole('row').filter({ hasText: RETURN_RESTOCK });
  await expect(restock).toHaveCount(1, { timeout: 10_000 });
  const cells = restock.getByRole('cell');
  await expect(cells.nth(1)).toHaveText('Mosaic Mirror');
  await expect(cells.nth(3)).toHaveText('1');
  await expect(cells.nth(4)).toHaveText('0');
  await expect(cells.nth(5)).toHaveText(/^RET-\d+$/);
});
