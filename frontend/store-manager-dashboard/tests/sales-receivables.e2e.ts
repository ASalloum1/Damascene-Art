import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from './support/staffSignIn';

// #266: the «المبيعات» and payments tabs as approved on #265 (variant C), for both manager roles.

// The same Arabic money run the reports print: sign, amount and currency kept left to right.
// ADR 0037: a whole amount stays whole, any other amount shows exactly two decimals.
const money = (value: number) => {
  const amount = Math.abs(value);
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `\u2066${value < 0 ? '−' : ''}$${amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u2069`;
};

// The server records sales on its own day, which is not the viewer's day around midnight.
const serverDay = (browser, path: string) => browser.evaluate(async (url: string) => (await (await fetch(url, { headers: { accept: 'application/json' } })).json()).data.workbench.business_date as string, path);

test('branch sales opens on today with the branch in-store sales, and old dues links open the dues tab', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });

  // A real in-store sale through the POS draft endpoints, so the day has a row to show.
  const tab = crypto.randomUUID();
  expect((await browserApi(browser, '/api/store-manager/pos/draft/lease', 'POST', { tab_id: tab })).status).toBe(200);
  const found = await browserApi(browser, '/api/store-manager/pos/products?search=Mosaic%20Mirror');
  const product = found.payload.data.products[0];
  expect((await browserApi(browser, '/api/store-manager/pos/draft/line', 'PUT', { tab_id: tab, revision: 0, product_id: product.id, quantity: 1 })).status).toBe(200);
  expect((await browserApi(browser, '/api/store-manager/pos/draft/review', 'POST', { tab_id: tab, revision: 1 })).status).toBe(200);
  const sold = await browserApi(browser, '/api/store-manager/pos/draft/sale', 'POST', { tab_id: tab, revision: 1, confirmation_key: crypto.randomUUID(), prices: [] });
  expect(sold.status).toBe(201);

  const firstReport = browser.waitForResponse(/\/api\/store-manager\/reports\/financial(?:\?|$)/);
  await openFromRail(screen, 'التقارير والإحصائيات');
  const response = await firstReport;
  const requested = new URL(response.url).searchParams;
  expect(requested.has('from')).toBe(false);
  expect(requested.has('to')).toBe(false);
  const initial = (await response.json()).data;
  await expect(main.getByRole('group', 'الفترة').getByRole('button', 'اليوم')).toHaveAttribute('aria-pressed', 'true');
  // What the figures cover stands behind the page's «i».
  await main.getByRole('button', 'شرح هذه الصفحة').tap();
  await expect(screen.getByText(/^مبيعات فرعك الحضورية/)).toBeVisible();
  await browser.keyboard.press('Escape');

  const day = await serverDay(browser, '/api/store-manager/dashboard');
  expect(initial.period.from).toBe(day);
  expect(initial.period.to).toBe(day);
  expect(initial.period.today).toBe(day);
  await expect(main.getByRole('row').filter({ hasText: sold.payload.sale.sale_number })).toBeVisible();
  await app.screenshot('business-day-branch-sales');
  await main.getByRole('tab', 'الخزينة', { exact: true }).tap();
  await expect(main.getByLabel('تاريخ كشف الخزينة')).toHaveValue(day);
  await expect(main.getByRole('region', 'حركات الخزينة').getByText('بيع حضوري').first()).toBeVisible();
  await app.screenshot('business-day-branch-treasury');
  const dayReport = browser.waitForResponse(new RegExp(`/api/store-manager/reports/financial[?].*from=${day}`));
  await app.open(`/store/reports?tab=sales&date=${day}`);
  const report = (await (await dayReport).json()).data;
  const sale = report.sales.find((item: { reference: string }) => item.reference === sold.payload.sale.sale_number);
  expect(sale, 'the sale just made is in the report of its day').toBeTruthy();
  const summary = main.getByRole('region', 'ملخص الفترة');
  const inStore = report.sales_by_channel.in_store;
  await expect(summary).toContainText(`صافي المبيعات ${money(Number(inStore.net_amount))}`);
  await expect(summary).toContainText(`المبيعات الحضورية بعد المفاصلة ${money(Number(inStore.sales_amount))}`);
  await expect(summary).toContainText('دفعه الفرع عن مرتجعات أونلاين');
  await expect(summary).toContainText('مستحق على الأونلاين، لا يُخصم');
  await expect(main.getByRole('row').filter({ hasText: sale.reference })).toContainText(money(Number(sale.amount)));
  // The branch sees its own store only: no store column, store filter or analytics view.
  await expect(main.getByRole('columnheader', 'المتجر')).toHaveCount(0);
  await expect(main.getByLabel('المتجر', { exact: true })).toHaveCount(0);
  await expect(main.getByRole('group', 'العرض')).toHaveCount(0);
  await expect(main.getByRole('tablist', 'التفاصيل').getByRole('tab', `مرتجعات أونلاين دفعها الفرع (${report.returns.length})`)).toBeVisible();

  for (const link of ['/store/reports?section=settlements', '/store/financial-reports?section=settlements']) {
    await app.open(link);
    await expect(main.getByRole('heading', 'مستحقّاتي على الأونلاين', { level: 2 })).toBeVisible({ timeout: 15_000 });
    await expect(browser).toHaveURL(/\/store\/reports\?.*tab=settlements/);
    await expect(browser).not.toHaveURL(/section=/);
  }
  await expect(main.getByRole('table').getByRole('columnheader', 'المتبقي له')).toBeVisible();
  await expect(main.getByRole('table').getByRole('columnheader', 'متاح للإرسال')).toHaveCount(0);
  // Owner 2026-12-18: workflow order; a branch sees no «متاح للإرسال» column.
  expect(await browser.evaluate(() => Array.from(
    document.querySelectorAll('main [aria-label="أرصدة الفروع"] table thead th'),
    (th) => th.textContent?.trim(),
  ))).toEqual(['الفرع', 'دفعه عن مرتجعات', 'المتبقي له', 'نقص', 'بالطريق', 'وصله']);
  expect(await browser.evaluate(() => Array.from(
    document.querySelectorAll('main [aria-label="أرصدة الفروع"] table tr > :not(:first-child)'),
    (cell) => getComputedStyle(cell).textAlign,
  ).every((align) => align === 'right'))).toBe(true); // one edge for the amounts of a column (#404)
});

test('online sales opens on today with online sales only, and the dues board sorts payments by state', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });

  const firstReport = browser.waitForResponse(/\/api\/online-manager\/reports\/financial(?:\?|$)/);
  await openFromRail(screen, 'التقارير والإحصائيات');
  const response = await firstReport;
  const requested = new URL(response.url).searchParams;
  expect(requested.has('from')).toBe(false);
  expect(requested.has('to')).toBe(false);
  const initial = (await response.json()).data;
  await expect(main.getByRole('group', 'الفترة').getByRole('button', 'اليوم')).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', 'شرح هذه الصفحة').tap();
  await expect(screen.getByText(/^مبيعات المتجر الإلكتروني فقط/)).toBeVisible();
  await browser.keyboard.press('Escape');

  const day = await serverDay(browser, '/api/online-manager/dashboard');
  expect(initial.period.from).toBe(day);
  expect(initial.period.to).toBe(day);
  expect(initial.period.today).toBe(day);
  await expect(main.getByRole('row').filter({ hasText: 'DA-E2E-76-SETTLEMENT' })).toBeVisible();
  const dayReport = browser.waitForResponse(new RegExp(`/api/online-manager/reports/financial[?].*from=${day}`));
  await app.open(`/store/reports?tab=sales&date=${day}`);
  const report = (await (await dayReport).json()).data;
  expect(report.sales.length).toBeGreaterThan(0);
  const summary = main.getByRole('region', 'ملخص الفترة');
  const online = report.sales_by_channel.online;
  await expect(summary).toContainText(`صافي المبيعات ${money(Number(online.net_amount))}`);
  await expect(summary).toContainText(`قيمة البيع بعد المفاصلة ${money(Number(online.sales_amount))}`);
  await expect(summary).toContainText(`المبالغ المردودة بتاريخ ردّها ${money(-Number(online.refunds_amount))}`);
  await expect(main.getByRole('row').filter({ hasText: 'DA-E2E-76-SETTLEMENT' })).toContainText(money(300));
  await expect(main.getByRole('group', 'العرض')).toHaveCount(0);
  await main.getByRole('tablist', 'التفاصيل').getByRole('tab', 'المصاريف ودفعات التجار').tap();
  await expect(main.getByRole('tabpanel', 'المصاريف ودفعات التجار').getByRole('link', 'المصاريف والدفعات')).toHaveAttribute('href', '/store/expenses-vendors');

  await app.open('/store/financial-reports?section=settlements');
  await expect(main.getByRole('heading', 'مستحقّات الفروع', { level: 2, exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(browser).toHaveURL(/\/store\/reports\?.*tab=settlements/);
  await expect(browser).not.toHaveURL(/section=/);

  const before = await browserApi(browser, '/api/online-manager/settlements');
  const branch = before.payload.data.branches.find((item: { name: string }) => item.name === 'Damascene Art Downtown');
  const sent = await browserApi(browser, '/api/online-manager/settlements', 'POST', { branch_store_id: branch.id, amount: '10.00', idempotency_key: crypto.randomUUID() });
  expect(sent.status).toBe(201);
  const settlements = (await browserApi(browser, '/api/online-manager/settlements')).payload.data.settlements as { reference: string; status: string }[];
  await app.open('/store/reports?tab=settlements');
  await expect(main.getByRole('table').getByRole('columnheader', 'متاح للإرسال')).toBeVisible({ timeout: 15_000 });
  const lanes = { in_transit: 'بالطريق', shortage: 'نقص قيد المتابعة', received: 'وصلت كاملة', resolved: 'حُسم النقص' };
  for (const [status, name] of Object.entries(lanes)) {
    const lane = main.getByRole('region', name, { exact: true });
    const expected = settlements.filter((settlement) => settlement.status === status);
    await expect(lane.getByRole('article')).toHaveCount(expected.length);
    for (const settlement of expected) {
      await expect(lane.getByRole('article').filter({ hasText: settlement.reference })).toBeVisible();
    }
    if (expected.length === 0) await expect(lane).toContainText('لا دفعات');
  }
});
