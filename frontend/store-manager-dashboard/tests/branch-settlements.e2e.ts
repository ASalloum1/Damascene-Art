import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function signIn(app, screen, account) {
  await app.open('/staff/login');
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
}

async function signOut(app, screen, main) {
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('menuitem', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
}

test('online manager sends and branch manager confirms actual cash with a later receipt on the same settlement', async ({ app, browser, screen }) => {
  const onlineManager = credentials.user('online');
  const branchManager = credentials.user('manager');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });

  await signIn(app, screen, onlineManager);
  const apiRoute = /\/api\//;
  const failures = {
    onlineSettlementLoad: true,
    onlineSend: true,
    branchSettlementLoad: true,
    branchReceipt: true,
    storeNotifications: true,
    onlineNotifications: true,
  };
  await browser.route(apiRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (pathname === '/api/online-manager/settlements' && method === 'GET' && failures.onlineSettlementLoad) {
      await route.fulfill({ status: 503, json: { message: 'Temporary settlement load failure' } });
      return;
    }
    if (pathname === '/api/online-manager/settlements' && method === 'POST' && failures.onlineSend) {
      failures.onlineSend = false;
      await route.fulfill({ status: 503, json: { message: 'Temporary settlement send failure' } });
      return;
    }
    if (pathname === '/api/store-manager/settlements' && method === 'GET' && failures.branchSettlementLoad) {
      await route.fulfill({ status: 503, json: { message: 'Temporary branch settlement load failure' } });
      return;
    }
    if (pathname.startsWith('/api/store-manager/settlements/') && pathname.endsWith('/receipts') && method === 'POST' && failures.branchReceipt) {
      failures.branchReceipt = false;
      await route.fulfill({ status: 503, json: { message: 'Temporary receipt failure' } });
      return;
    }
    if (pathname === '/api/store-manager/notifications' && method === 'GET' && failures.storeNotifications) {
      await route.fulfill({ status: 503, json: { message: 'Temporary notification failure' } });
      return;
    }
    if (pathname === '/api/online-manager/notifications' && method === 'GET' && failures.onlineNotifications) {
      await route.fulfill({ status: 503, json: { message: 'Temporary notification failure' } });
      return;
    }
    await route.continue();
  });
  let navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'التقارير والإحصائيات').tap();
  const initialSettlementsResponse = browser.waitForResponse(/\/api\/online-manager\/settlements(?:\?|$)/);
  await screen.getByRole('tab', 'مستحقّات الفروع').tap();
  const response = await initialSettlementsResponse;
  expect(response.status).toBe(503);
  await expect(main.getByRole('heading', 'تسديد مستحقات الفروع', { level: 1 })).toBeVisible();
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل تسويات الفروع.');
  await expect(main.getByText('لا توجد فروع نشطة')).toHaveCount(0);
  await expect(main.getByText('لا توجد دفعات مسجلة حتى الآن.')).toHaveCount(0);
  failures.onlineSettlementLoad = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText('Damascene Art Downtown')).toBeVisible();
  const downtownBranch = main.getByRole('article').filter({ hasText: 'Damascene Art Downtown' });
  await downtownBranch.getByLabel('مبلغ الإرسال إلى Damascene Art Downtown').fill('200');
  const failedSendResponse = browser.waitForResponse(/\/api\/online-manager\/settlements(?:\?|$)/);
  await downtownBranch.getByRole('button', 'إرسال الدفعة').tap();
  expect((await failedSendResponse).status).toBe(503);
  await expect(downtownBranch.getByRole('alert')).toContainText('تعذّر إرسال الدفعة.');
  await expect(downtownBranch.getByLabel('مبلغ الإرسال إلى Damascene Art Downtown')).toHaveValue('200');
  failures.onlineSend = false;
  await downtownBranch.getByRole('button', 'إرسال الدفعة').tap();
  const sentSettlement = main.getByRole('article').filter({ hasText: 'BS-0001' });
  await expect(sentSettlement).toContainText('بالطريق', { timeout: 10_000 });
  await expectRtlViewport(browser, 1440);
  await dismissToasts(screen);
  await screenshotFullPage(app, browser, 'branch-settlements-desktop');

  await signOut(app, screen, main);
  await signIn(app, screen, branchManager);
  navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'التقارير والإحصائيات').tap();
  const branchSettlementLoadResponse = browser.waitForResponse(/\/api\/store-manager\/settlements(?:\?|$)/);
  await screen.getByRole('tab', 'مستحقّات الأونلاين').tap();
  expect((await branchSettlementLoadResponse).status).toBe(503);
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل تسويات الفروع.');
  await expect(main.getByRole('heading', 'الدفعات الواردة', { level: 2 })).toHaveCount(0);
  await expect(main.getByRole('heading', 'مستحق الفرع', { level: 2 })).toHaveCount(0);
  await expect(main.getByText('لا توجد دفعات واردة')).toHaveCount(0);
  failures.branchSettlementLoad = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('heading', 'مستحق الفرع', { level: 2 })).toBeVisible();
  await expect(main.getByRole('heading', 'الدفعات الواردة', { level: 2 })).toBeVisible();
  const incoming = main.getByRole('article').filter({ hasText: 'BS-0001' });
  await expect(incoming).toContainText('بالطريق');
  await incoming.getByLabel('المبلغ المعدود للدفعة BS-0001').fill('180');
  const failedReceiptResponse = browser.waitForResponse(/\/api\/store-manager\/settlements\/\d+\/receipts(?:\?|$)/);
  await incoming.getByRole('button', 'تأكيد الاستلام الفعلي').tap();
  expect((await failedReceiptResponse).status).toBe(503);
  await expect(incoming.getByRole('alert')).toContainText('تعذّر تسجيل الاستلام.');
  await expect(incoming.getByLabel('المبلغ المعدود للدفعة BS-0001')).toHaveValue('180');
  failures.branchReceipt = false;
  await incoming.getByLabel('المبلغ المعدود للدفعة BS-0001').fill('0');
  await incoming.getByRole('button', 'تأكيد الاستلام الفعلي').tap();
  await expect(incoming).toContainText('فرق قيد التحقق', { timeout: 10_000 });
  await incoming.getByLabel('المبلغ المعدود للدفعة BS-0001').fill('180');
  await incoming.getByRole('button', 'تأكيد الاستلام الفعلي').tap();
  await expect(incoming).toContainText('فرق قيد التحقق', { timeout: 10_000 });
  await expect(incoming).toContainText('المستلم: Store Manager One');
  await expect(incoming).toContainText('الموقع: Damascene Art Downtown');
  await dismissToasts(screen);
  await screenshotFullPage(app, browser, 'branch-settlements-branch-manager-desktop');

  await incoming.getByLabel('المبلغ المعدود للدفعة BS-0001').fill('20');
  await incoming.getByRole('button', 'تأكيد الاستلام الفعلي').tap();
  await expect(incoming).toContainText('مكتمل الاستلام', { timeout: 10_000 });
  await dismissToasts(screen);
  await expectRtlViewport(browser, 1440);

  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'فتح القائمة').tap();
  navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'التقارير والإحصائيات').tap();
  await screen.getByRole('tab', 'مستحقّات الأونلاين').tap();
  await expect(main.getByRole('heading', 'الدفعات الواردة', { level: 2 })).toBeVisible();
  await expectRtlViewport(browser, 390);
  await dismissToasts(screen);
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('[aria-label="القائمة الجانبية"]');
    const bounds = sidebar?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await screenshotFullPage(app, browser, 'branch-settlements-branch-manager-mobile');
  await browser.setViewport({ width: 1440, height: 900 });

  const branchNotifButton = screen.getByRole('button', /^الإشعارات/);
  const failedBranchNotifResponse = browser.waitForResponse(/\/api\/store-manager\/notifications(?:\?|$)/);
  await branchNotifButton.tap();
  expect((await failedBranchNotifResponse).status).toBe(503);
  const branchNotifDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(branchNotifDialog).toBeVisible();
  await expect(branchNotifDialog.getByRole('alert')).toContainText('تعذّر تحميل الإشعارات.');
  await expect(branchNotifDialog.getByText('لا توجد إشعارات حالياً.')).toHaveCount(0);
  failures.storeNotifications = false;
  await branchNotifDialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(branchNotifDialog.getByText(/أرسل مدير الأونلاين/)).toBeVisible();
  await branchNotifButton.tap();
  await expect(branchNotifDialog).toHaveCount(0);

  await signOut(app, screen, main);
  await signIn(app, screen, onlineManager);
  const onlineNotifButton = screen.getByRole('button', /^الإشعارات/);
  const failedOnlineNotifResponse = browser.waitForResponse(/\/api\/online-manager\/notifications(?:\?|$)/);
  await onlineNotifButton.tap();
  expect((await failedOnlineNotifResponse).status).toBe(503);
  const onlineNotifDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(onlineNotifDialog).toBeVisible();
  await expect(onlineNotifDialog.getByRole('alert')).toContainText('تعذّر تحميل الإشعارات.');
  await expect(onlineNotifDialog.getByText('لا توجد إشعارات حالياً.')).toHaveCount(0);
  failures.onlineNotifications = false;
  await onlineNotifDialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(onlineNotifDialog.getByText(/أكد Store Manager One استلام 180/)).toBeVisible();
  await expect(onlineNotifDialog.getByText(/أكد Store Manager One استلام 20/)).toBeVisible();
  await onlineNotifButton.tap();
  await expect(onlineNotifDialog).toHaveCount(0);

  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'فتح القائمة').tap();
  navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'التقارير والإحصائيات').tap();
  await screen.getByRole('tab', 'مستحقّات الفروع').tap();
  await expectRtlViewport(browser, 390);
  await dismissToasts(screen);
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('[aria-label="القائمة الجانبية"]');
    const bounds = sidebar?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await screenshotFullPage(app, browser, 'branch-settlements-mobile');
  await browser.unroute(apiRoute);
});

async function dismissToasts(screen) {
  const dismissButtons = screen.getByRole('button', 'إغلاق الإشعار');
  while (await dismissButtons.count()) {
    const count = await dismissButtons.count();
    await dismissButtons.first().tap();
    await expect(dismissButtons).toHaveCount(count - 1);
  }
}

async function screenshotFullPage(app, browser, label) {
  const viewport = await browser.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    fullHeight: Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight,
      (document.querySelector('main')?.scrollHeight ?? 0) + 64,
    ),
  }));
  await browser.setViewport({ width: viewport.width, height: viewport.fullHeight });
  await app.screenshot(label);
  await browser.setViewport({ width: viewport.width, height: viewport.height });
}

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));
  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}
