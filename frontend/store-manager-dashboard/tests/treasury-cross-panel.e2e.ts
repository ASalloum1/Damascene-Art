import { readFileSync } from 'node:fs';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

if (process.env.E2E_TREASURY_CROSS_PANEL === 'true') {
  test('admin funding, variance adjustment and reversal persist into the store manager statement and notifications', async ({ app, browser, screen }) => {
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

    await main.getByRole('button', 'تغذية متجر').tap();
    dialog = screen.getByRole('dialog');
    const destinationOption = dialog.getByRole('option', /Damascene Art Downtown/);
    const destinationStoreId = await destinationOption.getAttribute('value');
    if (!destinationStoreId) throw new Error('The destination branch option had no store id.');
    await dialog.getByLabel('المتجر / الفرع').selectOption({ value: destinationStoreId });
    await expect(dialog.getByRole('heading', /Damascene Art Downtown/)).toBeVisible();
    await dialog.getByLabel('المبلغ').fill('25');
    await dialog.getByLabel('ملاحظة التغذية (اختيارية)').fill('Cross-panel E2E funding');
    const fundingResponse = browser.waitForResponse('**/api/admin/treasury/funding');
    const managementRefresh = browser.waitForResponse('**/api/admin/treasury/management');
    await dialog.getByRole('button', 'تأكيد التغذية').tap();
    const response = await fundingResponse;
    expect(response.status).toBe(201);
    const fundingPayload = await response.json<{ data: { funding: { reference: string } } }>();
    const reference = fundingPayload.data.funding.reference;
    const refreshedManagement = await managementRefresh;
    const managementPayload = await refreshedManagement.json<{ data: { movements: Array<{ reference: string }> } }>();
    expect(managementPayload.data.movements.some((movement) => movement.reference === reference)).toBe(true);
    await expect(main.getByText('تمت تغذية خزينة المتجر من خزينة الإدارة.', { exact: true })).toBeVisible();

    await main.getByRole('tab', 'سجل خزينة الإدارة').tap();
    await expect(main.getByRole('tabpanel', 'سجل خزينة الإدارة').getByText(reference)).toBeVisible();

    // #116: a counted surplus is closed by a reasoned adjustment, then that adjustment is reversed from the store statement.
    await main.getByRole('tab', /خزائن المتاجر/).tap();
    const branchRow = main.getByRole('row').filter({ hasText: 'Damascene Art Downtown' });
    await branchRow.getByRole('button', 'سحب نقد').tap();
    dialog = screen.getByRole('dialog');
    await dialog.getByRole('radio', /سحب جزئي/).tap();
    await dialog.getByLabel('مبلغ السحب').fill('10');
    await dialog.getByText('+ تسجيل عدّ فعلي أو فرق جرد', { exact: true }).tap();
    await dialog.getByLabel('النقد الفعلي قبل السحب').fill('230');
    await expect(dialog.getByText('فرق زيادة 5.00 $ عن المحسوب (225.00 $).', { exact: true })).toBeVisible();
    await dialog.getByRole('checkbox', /إغلاق الفرق بتسوية رصيد المتجر/).tap();
    await dialog.getByLabel('سبب الفرق (إلزامي)').fill('Cross-panel E2E unrecorded sale');
    const adjustmentResponse = browser.waitForResponse('**/api/admin/treasury/variance-adjustments');
    const withdrawalResponse = browser.waitForResponse('**/api/admin/treasury/withdrawals');
    await dialog.getByRole('button', 'أقر باستلام المبلغ المعروض').tap();
    const adjustment = await adjustmentResponse;
    expect(adjustment.status).toBe(201);
    const adjustmentReference = (await adjustment.json<{ data: { adjustment: { reference: string } } }>()).data.adjustment.reference;
    expect((await withdrawalResponse).status).toBe(201);
    await expect(main.getByText('تم تسجيل تسوية فرق الجرد والسحب وتحديث رصيد الخزانتين.', { exact: true })).toBeVisible();

    // The statement is the full site audit popup: management section plus reversible cash movements.
    await branchRow.getByRole('button', 'كشف').tap();
    dialog = screen.getByTestId('centered-popup-dialog');
    await expect(dialog).toContainText('تدقيق وكشف خزينة: Damascene Art Downtown');
    await expect(dialog.getByTestId('conditional-admin-section')).toContainText(adjustmentReference);
    await dialog.getByTestId('cash-movements-toggle').tap();
    await dialog.getByTestId(`reverse-movement-${adjustmentReference}`).tap();
    dialog = screen.getByRole('dialog');
    await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('-5.00 $ (220.00 $ → 215.00 $)');
    await dialog.getByLabel('سبب القيد العكسي (إلزامي)').fill('Cross-panel E2E sale was already recorded');
    const reversalResponse = browser.waitForResponse('**/api/admin/treasury/reversals');
    await dialog.getByRole('button', `تثبيت القيد العكسي لـ ${adjustmentReference}`).tap();
    const reversal = await reversalResponse;
    expect(reversal.status).toBe(201);
    const reversalReference = (await reversal.json<{ data: { reversal: { reference: string } } }>()).data.reversal.reference;
    await expect(main.getByText(`تم تسجيل القيد العكسي للحركة ${adjustmentReference} مع حفظ الحركة الأصلية في السجل.`, { exact: true })).toBeVisible();

    // Owner decision 4: the reopened variance is adjusted again from the store row, then that adjustment
    // is reversed from the same row through the real backend (net zero on the store treasury).
    await expect(branchRow.getByRole('button', 'عكس التسوية')).toHaveCount(0);
    await branchRow.getByRole('button', 'تسوية الفرق').tap();
    dialog = screen.getByRole('dialog');
    await dialog.getByLabel('سبب الفرق (إلزامي)').fill('Cross-panel E2E row adjustment');
    const rowAdjustmentResponse = browser.waitForResponse('**/api/admin/treasury/variance-adjustments');
    await dialog.getByRole('button', /تثبيت تسوية/).tap();
    const rowAdjustment = await rowAdjustmentResponse;
    expect(rowAdjustment.status).toBe(201);
    const rowAdjustmentReference = (await rowAdjustment.json<{ data: { adjustment: { reference: string } } }>()).data.adjustment.reference;
    await expect(main.getByText('تم تسجيل تسوية فرق الجرد وإشعار مدير المتجر.', { exact: true })).toBeVisible();
    await branchRow.getByRole('button', 'عكس التسوية').tap();
    dialog = screen.getByRole('dialog');
    await expect(dialog).toContainText(`عكس حركة (${rowAdjustmentReference})`);
    await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('-5.00 $ (220.00 $ → 215.00 $)');
    await expect(dialog.getByTestId('reversal-management-effect')).toHaveCount(0);
    await dialog.getByLabel('سبب القيد العكسي (إلزامي)').fill('Cross-panel E2E row reversal');
    const rowReversalResponse = browser.waitForResponse('**/api/admin/treasury/reversals');
    await dialog.getByRole('button', `تثبيت القيد العكسي لـ ${rowAdjustmentReference}`).tap();
    const rowReversal = await rowReversalResponse;
    expect(rowReversal.status).toBe(201);
    expect((await rowReversal.json<{ data: { reversal: { original_reference: string } } }>()).data.reversal.original_reference).toBe(rowAdjustmentReference);
    await expect(main.getByText(`تم تسجيل القيد العكسي للحركة ${rowAdjustmentReference} مع حفظ الحركة الأصلية في السجل.`, { exact: true })).toBeVisible();
    await expect(branchRow.getByRole('button', 'عكس التسوية')).toHaveCount(0);
    await expect(branchRow.getByRole('button', 'تسوية الفرق')).toBeVisible();

    // The Admin home rail card reads the same management treasury: 100 deposited, 25 funded, 10 withdrawn.
    await screen.getByRole('navigation').getByRole('button', 'الرئيسية').tap();
    const managementCard = main.getByTestId('management-treasury-rail-card');
    await expect(managementCard).toContainText('خزينة الإدارة');
    await expect(managementCard).toContainText('للمدير حصراً');
    await expect(managementCard.getByTestId('mgmt-treasury-balance')).toHaveText('85 $');
    await expect(managementCard.getByTestId('mgmt-treasury-out')).toHaveText('-25 $');
    await browser.evaluate(() => document.querySelector('[data-testid="management-treasury-rail-card"]')?.scrollIntoView({ block: 'center' }));
    await app.screenshot('admin-home-management-card');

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
    await expect(managementSection).toContainText('تغذية من خزينة الإدارة');
    await expect(managementSection).toContainText(reference);
    await expect(managementSection).toContainText('+25 $');
    await expect(managementSection).toContainText(adjustmentReference);
    await expect(managementSection).toContainText(reversalReference);
    await expect(statement.getByTestId('branch-treasury-section-3')).toContainText('صافي حركات الإدارة (+15 $)');
    // Reversing the adjustment reopens the counted surplus: 230 counted - 10 withdrawn vs 215 on the books.
    await expect(statement.getByTestId('popup-cash-count-status')).toHaveText('220 $ (فرق +5 $ عن المحسوب 215 $)');
    await browser.evaluate(() => document.querySelector('[data-testid="conditional-admin-section"]')?.scrollIntoView({ block: 'center' }));
    await app.screenshot('manager-home-management-section');
    await statement.getByTestId('cash-movements-toggle').tap();
    const fundingMovement = statement.getByTestId('cash-movement-item').filter({ hasText: reference });
    await expect(fundingMovement).toContainText('تغذية من خزينة الإدارة');
    await expect(fundingMovement).toContainText('Cross-panel E2E funding');
    await expect(fundingMovement).toContainText('Admin User');
    const adjustmentMovement = statement.getByTestId('cash-movement-item').filter({ hasText: 'Cross-panel E2E unrecorded sale' });
    await expect(adjustmentMovement).toContainText('تسوية فرق جرد');
    await expect(adjustmentMovement).toContainText(adjustmentReference);
    // The reversed adjustment carries a "معكوسة · TR-…" badge, so find the reversal by its reason.
    await expect(adjustmentMovement).toContainText(`معكوسة · ${reversalReference}`);
    const reversalMovement = statement.getByTestId('cash-movement-item').filter({ hasText: 'Cross-panel E2E sale was already recorded' });
    await expect(reversalMovement).toContainText('عكس حركة');
    await expect(reversalMovement).toContainText(reversalReference);
    await statement.getByRole('button', 'إغلاق النافذة المنبثقة').tap();

    // English, dark and 390px states of the same section.
    await screen.getByRole('button', 'قائمة الحساب').tap();
    await screen.getByLabel('اللغة').selectOption({ value: 'en' });
    await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
    await screen.getByRole('button', 'Account menu').tap();
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'ltr');
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('data-theme', 'dark');
    await browser.setViewport({ width: 390, height: 844 });
    await main.getByTestId('open-treasury-popup').tap();
    const englishSection = screen.getByTestId('centered-popup-dialog').getByTestId('conditional-admin-section');
    await expect(englishSection).toContainText('Management Treasury Movements Today');
    await expect(englishSection).toContainText('Funding from Management Treasury');
    await expect(englishSection).toContainText('+$25');
    await expect(englishSection).toContainText('Treasury Variance Adjustment');
    await expect(englishSection).toContainText('Movement Reversal');
    await expect(englishSection).toContainText(`Reverses ${adjustmentReference}: Cross-panel E2E sale was already recorded`);
    await expect(englishSection).toContainText(new RegExp(`Reversed\\s*\\(\\s*${reversalReference}\\s*\\)`));
    await browser.evaluate(() => document.querySelector('[data-testid="conditional-admin-section"]')?.scrollIntoView({ block: 'center' }));
    await expect.poll(() => browser.evaluate(() => {
      const section = document.querySelector('[data-testid="conditional-admin-section"]');
      return Boolean(section) && section.scrollWidth <= section.clientWidth && document.documentElement.scrollWidth <= window.innerWidth;
    })).toBe(true);
    await app.screenshot('manager-home-management-section-en-dark-390');
    await screen.getByTestId('centered-popup-dialog').getByRole('button', 'Close popup window').tap();
    await browser.setViewport({ width: 1280, height: 720 });
    await screen.getByRole('button', 'Account menu').tap();
    await screen.getByLabel('Appearance').selectOption({ value: 'light' });
    await screen.getByLabel('Language').selectOption({ value: 'ar' });
    await screen.getByRole('button', 'قائمة الحساب').tap();
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'rtl');

    await app.open('/store/?page=financial-reports&tab=treasury');
    await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
    const movements = main.getByRole('region', 'حركات إدارية على الخزينة');
    const fundingRow = movements.getByRole('row').filter({ hasText: reference });
    await expect(fundingRow).toContainText('25.00 $');
    await expect(fundingRow).toContainText('Admin User');
    await expect(fundingRow).toContainText('Cross-panel E2E funding');
    const adjustmentRow = movements.getByRole('row').filter({ hasText: 'Cross-panel E2E unrecorded sale' });
    await expect(adjustmentRow).toContainText(adjustmentReference);
    await expect(adjustmentRow).toContainText(new RegExp(`معكوسة\\s*\\(\\s*${reversalReference}\\s*\\)`));
    const reversalRow = movements.getByRole('row').filter({ hasText: 'Cross-panel E2E sale was already recorded' });
    await expect(reversalRow).toContainText(reversalReference);
    await expect(reversalRow).toContainText(new RegExp(`يعكس\\s*${adjustmentReference}`));
    await expect(main.getByText('215 $', { exact: true })).toBeVisible();
    await app.screenshot('manager-financial-report-management-movements');

    await browser.reload();
    await expect(main.getByRole('region', 'حركات إدارية على الخزينة').getByText(reference)).toBeVisible();
    await expect(main.getByText('215 $', { exact: true })).toBeVisible();

    await screen.getByRole('button', /^الإشعارات/).tap();
    const notifications = screen.getByRole('dialog', 'لوحة الإشعارات');
    await expect(notifications).toBeVisible({ timeout: 10_000 });
    await expect(notifications).toContainText(reference);
    await expect(notifications).toContainText('تغذية من خزينة الإدارة');
    await expect(notifications).toContainText('Cross-panel E2E funding');
    await expect(notifications).toContainText(`تسوية فرق الجرد ${adjustmentReference}`);
    await expect(notifications).toContainText('بمبلغ +5.00');
    await expect(notifications).toContainText(`القيد العكسي ${reversalReference} للحركة ${adjustmentReference}`);
    await expect(notifications).toContainText('بمبلغ -5.00');
    await app.screenshot('manager-treasury-notifications');
  });
}
