import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('admin dashboard opens the settlement shortfall that needs review', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const admin = credentials.user('admin');
  await app.open('/');
  await main.getByLabel('البريد الإلكتروني').fill(admin.username);
  await main.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();

  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await app.screenshot('admin-dashboard-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('nav');
    return window.innerWidth === 390 && sidebar?.getBoundingClientRect().width <= 66;
  }), { message: 'the Admin sidebar should finish shrinking at mobile width' }).toBe(true);
  await app.screenshot('admin-dashboard-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  const task = main.getByTestId('dashboard-task-settlements_with_shortfalls');
  await expect(task).toBeVisible();
  const settlement = task.getByRole('button', /BS-0002/);
  await expect(settlement).toBeVisible();
  await settlement.tap();

  await expect(main.getByRole('heading', 'متابعة تسويات الفروع', { level: 1 })).toBeVisible();
  const selectedSettlement = main.getByRole('article').filter({ hasText: 'BS-0002' });
  await expect(selectedSettlement).toContainText('Damascene Art Coast');
  await expect(selectedSettlement).toContainText('فرق قيد التحقق');
  await expect(selectedSettlement).toContainText('المبلغ الذي لن يصل');

  await screen.getByRole('navigation').getByRole('button', 'لوحة التحكم').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible();
  await main.getByTestId('dashboard-metric-today_online_sales').tap();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
  await expect(main.getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());
  await expect(main.getByLabel('من تاريخ')).toHaveValue(businessDate);
  await expect(main.getByLabel('إلى تاريخ')).toHaveValue(businessDate);
});
