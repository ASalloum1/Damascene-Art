import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('admin documents a missing settlement amount and sees the branch available balance update', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const apiRoute = /\/api\//;
  const failures = { settlementLoad: true, release: true, notifications: true };
  await browser.route(apiRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (pathname === '/api/admin/branch-settlements' && method === 'GET' && failures.settlementLoad) {
      await route.fulfill({ status: 503, json: { message: 'Temporary settlement load failure' } });
      return;
    }
    if (/^\/api\/admin\/branch-settlements\/\d+\/shortfall-release$/.test(pathname) && method === 'POST' && failures.release) {
      await route.fulfill({ status: 503, json: { message: 'Temporary shortfall release failure' } });
      return;
    }
    if (pathname === '/api/admin/notifications' && method === 'GET' && failures.notifications) {
      await route.fulfill({ status: 503, json: { message: 'Temporary notification failure' } });
      return;
    }
    await route.continue();
  });
  const navigation = screen.getByRole('navigation');
  const initialSettlementsResponse = browser.waitForResponse(/\/api\/admin\/branch-settlements(?:\?|$)/);
  await navigation.getByRole('button', 'التقارير والإحصائيات').tap();
  await screen.getByRole('tab', 'مستحقّات الفروع').tap();
  expect((await initialSettlementsResponse).status).toBe(503);
  await expect(main.getByRole('heading', 'متابعة تسويات الفروع', { level: 1 })).toBeVisible();
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل التسويات.');
  await expect(main.getByText('لا توجد فروع')).toHaveCount(0);
  await expect(main.getByText('لا توجد دفعات')).toHaveCount(0);
  failures.settlementLoad = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('region', 'أرصدة الفروع').getByRole('heading', 'Damascene Art Downtown')).toBeVisible();

  const settlement = main.getByRole('article').filter({ hasText: 'BS-0001' });
  await expect(settlement).toContainText('فرق قيد التحقق');
  await settlement.getByLabel('المبلغ المستلم للدفعة BS-0001').fill('0');
  await settlement.getByRole('button', 'تأكيد الاستلام').tap();
  await expect(settlement).toContainText('استلام 0');
  await settlement.getByLabel('مبلغ الفرق المحرر للدفعة BS-0001').fill('20');
  await settlement.getByLabel('سبب الحسم الموثق').fill('تم تدقيق النقد وتأكيد فقد المبلغ المتبقي.');
  const failedReleaseResponse = browser.waitForResponse(/\/api\/admin\/branch-settlements\/\d+\/shortfall-release(?:\?|$)/);
  await settlement.getByRole('button', 'تحرير المبلغ لدفعة جديدة').tap();
  expect((await failedReleaseResponse).status).toBe(503);
  await expect(settlement.getByRole('alert')).toContainText('تعذّر توثيق فرق الدفعة، أعد المحاولة.');
  await expect(settlement.getByLabel('مبلغ الفرق المحرر للدفعة BS-0001')).toHaveValue('20');
  await expect(settlement.getByLabel('سبب الحسم الموثق')).toHaveValue('تم تدقيق النقد وتأكيد فقد المبلغ المتبقي.');
  failures.release = false;
  failures.release = false;
  await settlement.getByRole('button', 'تحرير المبلغ لدفعة جديدة').tap();
  await expect(settlement).toContainText('حُسم النقص', { timeout: 10_000 });
  await expect(settlement).toContainText('تم تدقيق النقد وتأكيد فقد المبلغ المتبقي.');
  await expect(main.getByRole('region', 'أرصدة الفروع').getByText('120 $', { exact: true })).toHaveCount(2);
  await expectRtlViewport(browser, 1440);
  await dismissToasts(screen);
  await screenshotFullPage(app, browser, 'admin-branch-settlements-desktop');

  const notificationsButton = screen.getByRole('button', /^الإشعارات/);
  const failedNotificationsResponse = browser.waitForResponse(/\/api\/admin\/notifications(?:\?|$)/);
  await notificationsButton.tap();
  expect((await failedNotificationsResponse).status).toBe(503);
  const notificationsDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(notificationsDialog).toBeVisible();
  await expect(notificationsDialog.getByRole('alert')).toContainText('تعذّر تحميل الإشعارات.');
  await expect(notificationsDialog.getByText('لا توجد إشعارات حالياً.')).toHaveCount(0);
  failures.notifications = false;
  await notificationsDialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(notificationsDialog.getByText(/الفرق البالغ 20\.00 قيد التحقق/)).toBeVisible();
  await notificationsButton.tap();
  await expect(notificationsDialog).toHaveCount(0);

  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('heading', 'متابعة تسويات الفروع', { level: 1 })).toBeVisible();
  await expectRtlViewport(browser, 390);
  await dismissToasts(screen);
  await screenshotFullPage(app, browser, 'admin-branch-settlements-mobile');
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
