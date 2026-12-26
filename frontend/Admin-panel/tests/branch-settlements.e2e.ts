import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';

test('admin documents a missing settlement amount and sees the branch available balance update', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const apiRoute = /\/api\//;
  const failures = { settlementLoad: true, release: true, notifications: true };
  const releaseKeys: string[] = [];
  await browser.route(apiRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (pathname === '/api/admin/branch-settlements' && method === 'GET' && failures.settlementLoad) {
      await route.fulfill({ status: 503, json: { message: 'Temporary settlement load failure' } });
      return;
    }
    if (/^\/api\/admin\/branch-settlements\/\d+\/shortfall-release$/.test(pathname) && method === 'POST') {
      releaseKeys.push(JSON.parse(route.request.postData ?? '{}').idempotency_key);
      if (failures.release) {
        await route.fulfill({ status: 503, json: { message: 'Temporary shortfall release failure' } });
        return;
      }
    }
    if (pathname === '/api/admin/notifications' && method === 'GET' && failures.notifications) {
      await route.fulfill({ status: 503, json: { message: 'Temporary notification failure' } });
      return;
    }
    await route.continue();
  });
  const navigation = screen.getByRole('navigation');
  const initialSettlementsResponse = browser.waitForResponse(/\/api\/admin\/branch-settlements(?:\?|$)/);
  await navigation.getByRole('link', 'التقارير والإحصائيات').tap();
  await screen.getByRole('tab', 'مستحقّات الفروع').tap();
  expect((await initialSettlementsResponse).status).toBe(503);
  const title = main.getByRole('heading', 'مستحقّات الفروع', { level: 2, exact: true });
  await expect(title).toBeVisible();
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل البيانات');
  await expect(main.getByRole('table')).toHaveCount(0);
  await expect(main.getByText('لا دفعات تسديد بعد')).toHaveCount(0);
  failures.settlementLoad = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  const balances = main.getByRole('table');
  await expect(balances.getByRole('rowheader', 'Damascene Art Downtown')).toBeVisible();

  const shortLane = main.getByRole('region', 'نقص قيد المتابعة', { exact: true });
  const card = shortLane.getByRole('button').filter({ hasText: 'BS-0001' });
  const detail = screen.getByRole('dialog', 'BS-0001');
  await card.tap();
  await expect(browser).toHaveURL(/settlement=\d+/);
  await expect(detail).toContainText('نقص قيد المتابعة');
  // A zero receipt is a documented count: it keeps the shortfall open.
  await detail.getByLabel('استلمتُ بنفسي نقداً').fill('0');
  await detail.getByRole('button', 'تأكيد الاستلام').tap();
  await expect(detail).toHaveCount(0);
  await expect(browser).not.toHaveURL(/settlement=/);
  await card.tap();
  await expect(detail).toContainText(/استُلم \u2066?\$0\u2069? بعد العدّ/);

  await detail.getByLabel('نقص لن يصل').fill('20');
  expect.soft(await growingNoteProblems(browser, detail.getByLabel('سبب الحسم الموثّق'))).toEqual([]);
  await detail.getByLabel('سبب الحسم الموثّق').fill('تم تدقيق النقد وتأكيد فقد المبلغ المتبقي.');
  const failedReleaseResponse = browser.waitForResponse(/\/api\/admin\/branch-settlements\/\d+\/shortfall-release(?:\?|$)/);
  await detail.getByRole('button', 'تحرير النقص').tap();
  expect((await failedReleaseResponse).status).toBe(503);
  // The earlier receipt's success toast can still be inside the reopened dialog.
  const releaseError = detail.getByRole('alert').filter({ hasNot: screen.getByRole('button', 'إغلاق الإشعار') });
  await expect(releaseError).toContainText('تعذّر الحفظ.');
  await expect(releaseError).toContainText('سيبقى رقم العملية نفسه');
  await expect(detail.getByLabel('نقص لن يصل')).toHaveValue('20');
  await expect(detail.getByLabel('سبب الحسم الموثّق')).toHaveValue('تم تدقيق النقد وتأكيد فقد المبلغ المتبقي.');
  failures.release = false;
  await detail.getByRole('button', 'تحرير النقص').tap();
  await expect(detail).toHaveCount(0);
  // The retried release is the same operation, so the server cannot record it twice.
  expect(releaseKeys).toHaveLength(2);
  expect(releaseKeys[1]).toBe(releaseKeys[0]);

  const resolved = main.getByRole('region', 'حُسم النقص', { exact: true }).getByRole('button').filter({ hasText: 'BS-0001' });
  await expect(resolved).toBeVisible({ timeout: 10_000 });
  await resolved.tap();
  await expect(detail).toContainText('حُسم النقص');
  await expect(detail).toContainText('تم تدقيق النقد وتأكيد فقد المبلغ المتبقي.');
  await expect(detail.getByLabel('استلمتُ بنفسي نقداً')).toHaveCount(0);
  await expect(detail.getByLabel('نقص لن يصل')).toHaveCount(0);
  await detail.getByRole('button', 'إغلاق التفاصيل').tap();
  await expect(detail).toHaveCount(0);
  // The released amount is owed again and available to send: 120 in both columns.
  const downtown = balances.getByRole('row').filter({ hasText: 'Damascene Art Downtown' });
  await expect(downtown.getByText(/^\u2066?\$120\u2069?$/)).toHaveCount(2);
  await expectRtlViewport(browser, 1440);
  await dismissToasts(screen);
  await screenshotFullPage(app, browser, 'admin-branch-settlements-desktop');

  const notificationsButton = screen.getByRole('button', /^الإشعارات/);
  const failedNotificationsResponse = browser.waitForResponse(/\/api\/admin\/notifications(?:\?|$)/);
  await notificationsButton.tap();
  expect((await failedNotificationsResponse).status).toBe(503);
  const notificationsDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(notificationsDialog).toBeVisible();
  await expect(notificationsDialog.getByRole('alert')).toContainText('تعذّر تحميل الإشعارات');
  await expect(notificationsDialog.getByText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.')).toHaveCount(0);
  failures.notifications = false;
  await notificationsDialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(notificationsDialog.getByText(/الفرق البالغ \$20 قيد التحقق/)).toBeVisible();
  await notificationsButton.tap();
  await expect(notificationsDialog).toHaveCount(0);

  await browser.setViewport({ width: 390, height: 844 });
  await expect(title).toBeVisible();
  // A phone shows one lane at a time, chosen from the status tabs.
  await main.getByRole('tablist', 'حالات الدفعات').getByRole('tab', /^حُسم النقص/).tap();
  await expect(main.getByRole('tabpanel', 'حُسم النقص').getByRole('button').filter({ hasText: 'BS-0001' })).toBeVisible();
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
      (document.querySelector('[data-page-body]')?.scrollHeight ?? 0) + 64,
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
