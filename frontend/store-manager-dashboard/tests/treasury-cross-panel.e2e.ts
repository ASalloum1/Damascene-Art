import { readFileSync } from 'node:fs';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

if (process.env.E2E_TREASURY_CROSS_PANEL === 'true') {
  test('admin funding persists into the store manager statement and notification', async ({ app, browser, screen }) => {
    const { adminUrl } = JSON.parse(readFileSync(new URL('../.e2e/treasury-cross-panel.json', import.meta.url), 'utf8')) as { adminUrl: string };
    const admin = credentials.user('admin');
    const manager = credentials.user('manager');
    const main = screen.getByRole('main');

    await browser.clearCookies();
    await browser.goto(adminUrl);
    await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
    await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
    await screen.getByLabel('كلمة المرور').fill(admin.password);
    const adminLogin = browser.waitForResponse('**/api/staff/login');
    await screen.getByRole('button', 'تسجيل الدخول').tap();
    expect((await adminLogin).status).toBe(200);
    await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

    await screen.getByRole('navigation').getByRole('button', 'إدارة الخزائن').tap();
    await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible();
    const treasuryCard = main.getByRole('region', 'إدارة الخزائن');

    await main.getByRole('button', 'إيداع مباشر').tap();
    let dialog = screen.getByRole('dialog');
    await dialog.getByLabel('المبلغ').fill('100');
    await dialog.getByLabel('ملاحظة الإيداع (إلزامية)').fill('Cross-panel E2E opening cash');
    const depositResponse = browser.waitForResponse('**/api/admin/treasury/deposits');
    await dialog.getByRole('button', 'تأكيد الإيداع').tap();
    expect((await depositResponse).status).toBe(201);
    await expect(main.getByText('تم تسجيل الإيداع في خزينة الإدارة.', { exact: true })).toBeVisible();
    await expect(treasuryCard).toContainText('100.00 $');
    await expect(main.getByRole('row').filter({ hasText: 'Damascene Art Downtown' })).toBeVisible();

    await main.getByRole('button', 'تحويل لمتجر').tap();
    dialog = screen.getByRole('dialog');
    const destinationOption = dialog.getByRole('option', /Damascene Art Downtown/);
    const destinationStoreId = await destinationOption.getAttribute('value');
    if (!destinationStoreId) throw new Error('The destination branch option had no store id.');
    await dialog.getByLabel('المتجر / الفرع').selectOption({ value: destinationStoreId });
    await expect(dialog.getByRole('heading', /Damascene Art Downtown/)).toBeVisible();
    await dialog.getByLabel('المبلغ').fill('25');
    await dialog.getByLabel('ملاحظة التحويل (اختيارية)').fill('Cross-panel E2E funding');
    const fundingResponse = browser.waitForResponse('**/api/admin/treasury/funding');
    const managementRefresh = browser.waitForResponse('**/api/admin/treasury/management');
    await dialog.getByRole('button', 'تأكيد التمويل').tap();
    const response = await fundingResponse;
    expect(response.status).toBe(201);
    const fundingPayload = await response.json<{ data: { funding: { reference: string } } }>();
    const reference = fundingPayload.data.funding.reference;
    const refreshedManagement = await managementRefresh;
    const managementPayload = await refreshedManagement.json<{ data: { movements: Array<{ reference: string }> } }>();
    expect(managementPayload.data.movements.some((movement) => movement.reference === reference)).toBe(true);
    await expect(main.getByText('تم تحويل النقد إلى خزينة المتجر.', { exact: true })).toBeVisible();

    await main.getByRole('tab', 'سجل خزينة الإدارة').tap();
    await expect(main.getByRole('tabpanel', 'سجل خزينة الإدارة').getByText(reference)).toBeVisible();

    await browser.clearCookies();
    await app.open('/staff/login');
    await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
    await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
    await screen.getByLabel('كلمة المرور').fill(manager.password);
    const managerLogin = browser.waitForResponse('**/api/staff/login');
    await screen.getByRole('button', 'تسجيل الدخول').tap();
    expect((await managerLogin).status).toBe(200);
    await expect(browser).toHaveURL('/store/');

    // The home workbench statement shows the funding only in its conditional management section (#95).
    await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
    await main.getByTestId('open-treasury-popup').tap();
    const statement = screen.getByTestId('centered-popup-dialog');
    const managementSection = statement.getByTestId('conditional-admin-section');
    await expect(managementSection).toContainText('حركات الإدارة على الخزينة اليوم');
    await expect(managementSection).toContainText('تمويل من خزينة الإدارة');
    await expect(managementSection).toContainText(reference);
    await expect(managementSection).toContainText('+25 $');
    await expect(statement.getByTestId('branch-treasury-section-3')).toContainText('صافي حركات الإدارة (+25 $)');
    await browser.evaluate(() => document.querySelector('[data-testid="conditional-admin-section"]')?.scrollIntoView({ block: 'center' }));
    await app.screenshot('manager-home-management-section');
    await statement.getByTestId('cash-movements-toggle').tap();
    const fundingMovement = statement.getByTestId('cash-movement-item').filter({ hasText: reference });
    await expect(fundingMovement).toContainText('تمويل من خزينة الإدارة');
    await expect(fundingMovement).toContainText('Cross-panel E2E funding');
    await expect(fundingMovement).toContainText('Admin User');
    await statement.getByRole('button', 'إغلاق النافذة المنبثقة').tap();

    // English, dark and 390px states of the same section.
    await main.getByTestId('workbench-lang-toggle').tap();
    await main.getByTestId('workbench-theme-toggle').tap();
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'ltr');
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('data-theme', 'dark');
    await browser.setViewport({ width: 390, height: 844 });
    await main.getByTestId('open-treasury-popup').tap();
    const englishSection = screen.getByTestId('centered-popup-dialog').getByTestId('conditional-admin-section');
    await expect(englishSection).toContainText('Management Treasury Movements Today');
    await expect(englishSection).toContainText('Funding from Management Treasury');
    await expect(englishSection).toContainText('+$25');
    await browser.evaluate(() => document.querySelector('[data-testid="conditional-admin-section"]')?.scrollIntoView({ block: 'center' }));
    await expect.poll(() => browser.evaluate(() => {
      const section = document.querySelector('[data-testid="conditional-admin-section"]');
      return Boolean(section) && section.scrollWidth <= section.clientWidth && document.documentElement.scrollWidth <= window.innerWidth;
    })).toBe(true);
    await app.screenshot('manager-home-management-section-en-dark-390');
    await screen.getByTestId('centered-popup-dialog').getByRole('button', 'Close popup window').tap();
    await browser.setViewport({ width: 1280, height: 720 });
    await main.getByTestId('workbench-theme-toggle').tap();
    await main.getByTestId('workbench-lang-toggle').tap();
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'rtl');

    await app.open('/store/?page=financial-reports&tab=treasury');
    await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
    const movements = main.getByRole('region', 'حركات إدارية على الخزينة');
    await expect(movements.getByText(reference)).toBeVisible();
    await expect(movements.getByText('25.00 $', { exact: true })).toBeVisible();
    await expect(movements.getByText('Admin User')).toBeVisible();
    await expect(movements.getByText('Cross-panel E2E funding')).toBeVisible();
    await expect(main.getByText('225 $', { exact: true })).toBeVisible();

    await browser.reload();
    await expect(main.getByRole('region', 'حركات إدارية على الخزينة').getByText(reference)).toBeVisible();
    await expect(main.getByText('225 $', { exact: true })).toBeVisible();

    await screen.getByRole('button', /^الإشعارات/).tap();
    const notifications = screen.getByRole('dialog', 'لوحة الإشعارات');
    await expect(notifications).toBeVisible({ timeout: 10_000 });
    await expect(notifications).toContainText(reference);
    await expect(notifications).toContainText('Cross-panel E2E funding');
  });
}
