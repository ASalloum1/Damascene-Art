import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInStaff } from './support/staffSignIn';

async function signOut(app, screen, main) {
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
}

// Reads a branch-balances row by its column headings, so a column move does not change what is compared.
function readBalances(rowName: string) {
  const amount = (text: string | null | undefined) => Number((text ?? '').replace(/[^0-9.]/g, ''));
  const table = document.querySelector('main [aria-label="أرصدة الفروع"] table');
  const heads = Array.from(table?.querySelectorAll('thead th') ?? [], (th) => th.textContent?.trim() ?? '');
  const row = Array.from(table?.querySelectorAll('tbody tr, tfoot tr') ?? [])
    .find((tr) => tr.querySelector('th')?.textContent?.trim() === rowName);
  const cell = (head: string) => amount(row?.children[heads.indexOf(head)]?.textContent);
  return { owed: cell('المتبقي له'), inTransit: cell('بالطريق') };
}

// Owner 2026-12-18: the balances table reads in workflow order, and the «الكل» row follows the same columns.
const BALANCE_HEADINGS = ['الفرع', 'دفعه عن مرتجعات', 'المتبقي له', 'متاح للإرسال', 'نقص', 'بالطريق', 'وصله'];
function readBalanceColumns() {
  const amount = (text: string | null | undefined) => Math.round(Number((text ?? '').replace(/[^0-9.]/g, '')) * 100);
  const table = document.querySelector('main [aria-label="أرصدة الفروع"] table');
  const heads = Array.from(table?.querySelectorAll('thead th') ?? [], (th) => th.textContent?.trim() ?? '');
  const rows = Array.from(table?.querySelectorAll('tbody tr') ?? []);
  const totals = table?.querySelector('tfoot tr');
  const totalsMatchColumns = heads.slice(1).every((_, index) => amount(totals?.children[index + 1]?.textContent)
    === rows.reduce((sum, row) => sum + amount(row.children[index + 1]?.textContent), 0));
  // One table for every staff page (#404): the head, the amounts and «الكل» of a column share one edge. It stands
  // in for the centring of 2026-12-18 while the owner looks at the new panels.
  const amounts = Array.from(table?.querySelectorAll('tr') ?? []).flatMap((line) => Array.from(line.children).slice(1));
  const lineUp = amounts.every((cell) => getComputedStyle(cell).textAlign === 'right');
  return { heads, totalsMatchColumns, lineUp: Boolean(totals) && lineUp };
}

test('online manager sends and branch manager confirms actual cash with a later receipt on the same settlement', async ({ app, browser, screen }) => {
  const onlineManager = credentials.user('online');
  const branchManager = credentials.user('manager');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });

  await signInStaff({ app, browser, screen }, onlineManager);
  const apiRoute = /\/api\//;
  const failures = {
    onlineSettlementLoad: true,
    onlineSend: true,
    branchSettlementLoad: true,
    branchReceipt: true,
    storeNotifications: true,
    onlineNotifications: true,
  };
  const sendKeys: string[] = [];
  await browser.route(apiRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (pathname === '/api/online-manager/settlements' && method === 'GET' && failures.onlineSettlementLoad) {
      await route.fulfill({ status: 503, json: { message: 'Temporary settlement load failure' } });
      return;
    }
    if (pathname === '/api/online-manager/settlements' && method === 'POST') {
      sendKeys.push(JSON.parse(route.request.postData ?? '{}').idempotency_key);
      if (failures.onlineSend) {
        failures.onlineSend = false;
        await route.fulfill({ status: 503, json: { message: 'Temporary settlement send failure' } });
        return;
      }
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
  const lane = (name: string) => main.getByRole('region', name, { exact: true });
  const card = (name: string) => lane(name).getByRole('button').filter({ hasText: 'BS-0001' });
  const detail = screen.getByRole('dialog', 'BS-0001');
  const onlineTitle = main.getByRole('heading', 'مستحقّات الفروع', { level: 2, exact: true });
  const branchTitle = main.getByRole('heading', 'مستحقّاتي على الأونلاين', { level: 2 });

  await openFromRail(screen, 'التقارير والإحصائيات');
  const initialSettlementsResponse = browser.waitForResponse(/\/api\/online-manager\/settlements(?:\?|$)/);
  await screen.getByRole('tab', 'مستحقّات الفروع').tap();
  const response = await initialSettlementsResponse;
  expect(response.status).toBe(503);
  await expect(onlineTitle).toBeVisible();
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل البيانات');
  await expect(main.getByRole('table')).toHaveCount(0);
  await expect(main.getByText('لا دفعات تسديد بعد')).toHaveCount(0);
  failures.onlineSettlementLoad = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('table').getByRole('rowheader', 'Damascene Art Downtown')).toBeVisible();
  expect(await browser.evaluate(readBalanceColumns)).toEqual({ heads: BALANCE_HEADINGS, totalsMatchColumns: true, lineUp: true });
  const branchBefore = await browser.evaluate(readBalances, 'Damascene Art Downtown');
  const allBefore = await browser.evaluate(readBalances, 'الكل');
  const newPayment = main.getByRole('region', 'دفعة جديدة');
  const sendAmount = newPayment.getByLabel('مبلغ الدفعة إلى Damascene Art Downtown');
  await sendAmount.fill('200');
  const failedSendResponse = browser.waitForResponse(/\/api\/online-manager\/settlements(?:\?|$)/);
  await newPayment.getByRole('button', 'إرسال الدفعة').tap();
  expect((await failedSendResponse).status).toBe(503);
  await expect(newPayment.getByRole('alert')).toContainText('تعذّر الحفظ.');
  await expect(sendAmount).toHaveValue('200');
  await newPayment.getByRole('button', 'إرسال الدفعة').tap();
  await expect(card('بالطريق')).toBeVisible({ timeout: 10_000 });
  // The sent 200 leaves «المتبقي له» and is counted once, under «بالطريق», until the branch confirms it (#76).
  await expect.poll(() => browser.evaluate(readBalances, 'Damascene Art Downtown'))
    .toEqual({ owed: branchBefore.owed - 200, inTransit: branchBefore.inTransit + 200 });
  expect(await browser.evaluate(readBalances, 'الكل')).toEqual({ owed: allBefore.owed - 200, inTransit: allBefore.inTransit + 200 });
  // The retried send is the same operation, so the server cannot send it twice.
  expect(sendKeys).toHaveLength(2);
  expect(sendKeys[1]).toBe(sendKeys[0]);
  // The online manager follows the payment but cannot record its receipt or release it.
  await card('بالطريق').tap();
  await expect(detail).toContainText('ينتظر الفرع عدّ الدفعة.');
  await expect(detail.getByRole('button', 'تأكيد الاستلام')).toHaveCount(0);
  await expect(detail.getByRole('button', 'تحرير النقص')).toHaveCount(0);
  await detail.getByRole('button', 'إغلاق التفاصيل').tap();
  await expect(detail).toHaveCount(0);
  await expectRtlViewport(browser, 1440);
  await dismissToasts(screen);
  await screenshotFullPage(app, browser, 'branch-settlements-desktop');

  await signOut(app, screen, main);
  await signInStaff({ app, browser, screen }, branchManager);
  await openFromRail(screen, 'التقارير والإحصائيات');
  const branchSettlementLoadResponse = browser.waitForResponse(/\/api\/store-manager\/settlements(?:\?|$)/);
  await screen.getByRole('tab', 'مستحقّات الأونلاين').tap();
  expect((await branchSettlementLoadResponse).status).toBe(503);
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل البيانات');
  await expect(main.getByRole('table')).toHaveCount(0);
  await expect(main.getByRole('region', 'بالطريق', { exact: true })).toHaveCount(0);
  await expect(main.getByText('لا دفعات تسديد بعد')).toHaveCount(0);
  failures.branchSettlementLoad = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(branchTitle).toBeVisible();
  await expect(main.getByRole('table').getByRole('rowheader', 'Damascene Art Downtown')).toBeVisible();
  await card('بالطريق').tap();
  await expect(detail).toContainText('بالطريق');
  const counted = detail.getByLabel('المبلغ الذي عددته واستلمته الآن');
  const confirm = detail.getByRole('button', 'تأكيد الاستلام');
  await counted.fill('180');
  const failedReceiptResponse = browser.waitForResponse(/\/api\/store-manager\/settlements\/\d+\/receipts(?:\?|$)/);
  await confirm.tap();
  expect((await failedReceiptResponse).status).toBe(503);
  await expect(detail.getByRole('alert')).toContainText('تعذّر الحفظ.');
  await expect(counted).toHaveValue('180');
  await counted.fill('0');
  await confirm.tap();
  await expect(detail).toHaveCount(0);
  await expect(card('نقص قيد المتابعة')).toBeVisible({ timeout: 10_000 });
  await card('نقص قيد المتابعة').tap();
  await counted.fill('180');
  await confirm.tap();
  await expect(detail).toHaveCount(0);
  await expect(card('نقص قيد المتابعة')).toContainText(/ناقص من \u2066?\$200/, { timeout: 10_000 });
  await card('نقص قيد المتابعة').tap();
  // Each receipt names who counted it and where.
  const movement = detail.getByRole('list', 'حركة الدفعة BS-0001');
  await expect(movement).toContainText(/استُلم \u2066?\$180\u2069? بعد العدّ/);
  await expect(movement).toContainText('Store Manager One');
  await expect(movement).toContainText('Damascene Art Downtown');
  // Only Admin may release a shortfall.
  await expect(detail.getByLabel('نقص لن يصل')).toHaveCount(0);
  await screenshotFullPage(app, browser, 'branch-settlements-branch-manager-desktop');

  await counted.fill('20');
  await confirm.tap();
  await expect(detail).toHaveCount(0);
  await expect(card('وصلت كاملة')).toBeVisible({ timeout: 10_000 });
  await dismissToasts(screen);
  await expectRtlViewport(browser, 1440);

  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة الرئيسية').getByRole('link', 'التقارير والإحصائيات').tap();
  await screen.getByRole('tab', 'مستحقّات الأونلاين').tap();
  await expect(branchTitle).toBeVisible();
  // A phone shows one lane at a time, chosen from the status tabs.
  await main.getByRole('tablist', 'حالات الدفعات').getByRole('tab', /^وصلت كاملة/).tap();
  await expect(main.getByRole('tabpanel', 'وصلت كاملة').getByRole('button').filter({ hasText: 'BS-0001' })).toBeVisible();
  await expectRtlViewport(browser, 390);
  await dismissToasts(screen);
  await expectMobileDrawerClosed(screen);
  await screenshotFullPage(app, browser, 'branch-settlements-branch-manager-mobile');
  await browser.setViewport({ width: 1440, height: 900 });

  const branchNotifButton = screen.getByRole('button', /^الإشعارات/);
  const failedBranchNotifResponse = browser.waitForResponse(/\/api\/store-manager\/notifications(?:\?|$)/);
  await branchNotifButton.tap();
  expect((await failedBranchNotifResponse).status).toBe(503);
  const branchNotifDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(branchNotifDialog).toBeVisible();
  await expect(branchNotifDialog.getByRole('alert')).toContainText('تعذّر تحميل الإشعارات');
  await expect(branchNotifDialog.getByText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.')).toHaveCount(0);
  failures.storeNotifications = false;
  await branchNotifDialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(branchNotifDialog.getByText(/أرسل مدير المتجر الإلكتروني \$200 /)).toBeVisible();
  await branchNotifButton.tap();
  await expect(branchNotifDialog).toHaveCount(0);

  await signOut(app, screen, main);
  await signInStaff({ app, browser, screen }, onlineManager);
  const onlineNotifButton = screen.getByRole('button', /^الإشعارات/);
  const failedOnlineNotifResponse = browser.waitForResponse(/\/api\/online-manager\/notifications(?:\?|$)/);
  await onlineNotifButton.tap();
  expect((await failedOnlineNotifResponse).status).toBe(503);
  const onlineNotifDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(onlineNotifDialog).toBeVisible();
  await expect(onlineNotifDialog.getByRole('alert')).toContainText('تعذّر تحميل الإشعارات');
  await expect(onlineNotifDialog.getByText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.')).toHaveCount(0);
  failures.onlineNotifications = false;
  await onlineNotifDialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(onlineNotifDialog.getByText(/أكد \u2068Store Manager One\u2069 استلام \$180 /)).toBeVisible();
  await expect(onlineNotifDialog.getByText(/أكد \u2068Store Manager One\u2069 استلام \$20 /)).toBeVisible();
  await onlineNotifButton.tap();
  await expect(onlineNotifDialog).toHaveCount(0);

  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة الرئيسية').getByRole('link', 'التقارير والإحصائيات').tap();
  await screen.getByRole('tab', 'مستحقّات الفروع').tap();
  await expect(onlineTitle).toBeVisible();
  await expectRtlViewport(browser, 390);
  await dismissToasts(screen);
  await expectMobileDrawerClosed(screen);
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
