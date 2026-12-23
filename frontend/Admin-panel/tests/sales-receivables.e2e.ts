import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #266: the «المبيعات» and «مستحقّات الفروع» tabs as approved on #265 (variant C), for Admin.

// The same Arabic money run the reports print: sign, amount and currency kept left to right.
// ADR 0037: a whole amount stays whole, any other amount shows exactly two decimals.
const money = (value: number) => {
  const amount = Math.abs(value);
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `\u2066${value < 0 ? '−' : ''}$${amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u2069`;
};

// The seed posts its rows on the server's day, which is not the viewer's day around midnight.
const serverDay = (browser) => browser.evaluate(async () => (await (await fetch('/api/admin/dashboard', { headers: { accept: 'application/json' } })).json()).data.workbench.business_date as string);

test('admin sales opens on today with the report, the analytics view and the store filter', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const firstReport = browser.waitForResponse(/\/api\/admin\/reports\/financial(?:\?|$)/);
  await screen.getByRole('navigation').getByRole('link', 'التقارير والإحصائيات').tap();
  const response = await firstReport;
  const requested = new URL(response.url).searchParams;
  expect(requested.has('from')).toBe(false);
  expect(requested.has('to')).toBe(false);
  const initial = (await response.json()).data;

  const period = main.getByRole('group', 'الفترة');
  await expect(period.getByRole('button', 'اليوم')).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 1 })).toBeVisible();
  await expect(main.getByText('كل المتاجر، أو متجر واحد من الفلتر')).toBeVisible();

  const day = await serverDay(browser);
  expect(initial.period.from).toBe(day);
  expect(initial.period.to).toBe(day);
  expect(initial.period.today).toBe(day);
  await expect(main.getByRole('row').filter({ hasText: 'DA-E2E-76-SETTLEMENT' })).toBeVisible();
  const dayReport = browser.waitForResponse(new RegExp(`/api/admin/reports/financial[?].*from=${day}`));
  await app.open(`/reports?tab=sales&date=${day}`);
  const report = (await (await dayReport).json()).data;
  expect(report.sales.length).toBeGreaterThan(0);
  expect(report.returns.length).toBeGreaterThan(0);

  const { online, in_store: inStore } = report.sales_by_channel;
  const summary = main.getByRole('region', 'ملخص الفترة');
  await expect(summary).toContainText(`صافي المبيعات ${money(Number(online.net_amount) + Number(inStore.net_amount))}`);
  await expect(summary).toContainText(`قيمة البيع بعد المفاصلة ${money(Number(online.sales_amount) + Number(inStore.sales_amount))}`);
  const refunds = Number(online.refunds_amount) + Number(inStore.refunds_amount);
  await expect(summary).toContainText(`المبالغ المردودة بتاريخ ردّها ${money(-refunds)}`);
  await expect(summary.getByRole('figure', /المبيعات اليومية/)).toBeVisible();

  const details = main.getByRole('tablist', 'التفاصيل');
  await expect(details.getByRole('tab', `المبيعات (${report.sales.length})`)).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByRole('row').filter({ hasText: 'DA-E2E-76-SETTLEMENT' })).toContainText(money(300));
  await details.getByRole('tab', `المبالغ المردودة (${report.returns.length})`).tap();
  await expect(browser).toHaveURL(/section=returns/);
  await expect(main.getByRole('columnheader', 'متجر ردّ المبلغ')).toBeVisible();
  await details.getByRole('tab', 'المصاريف ودفعات التجار').tap();
  const spending = main.getByRole('tabpanel', 'المصاريف ودفعات التجار');
  await expect(spending).toContainText(`إجمالي المصاريف ${money(Number(report.expenses.expense_total))}`);
  await expect(spending).toContainText(`إجمالي دفعات التجّار ${money(Number(report.expenses.vendor_payment_total))}`);
  await expect(spending.getByRole('link', 'المصاريف والدفعات')).toHaveAttribute('href', '/expenses-vendors');

  await main.getByRole('group', 'العرض').getByRole('button', 'التحليلات').tap();
  await expect(browser).toHaveURL(/view=analytics/);
  await expect(main.getByRole('heading', 'توزيع البيع بين القناتين')).toBeVisible();
  await expect(main.getByRole('heading', 'ترتيب المتاجر حسب قيمة البيع')).toBeVisible();
  const bestSellers = main.getByRole('region', 'أكثر المنتجات مبيعاً');
  expect(report.top_products.length).toBeGreaterThan(0);
  await expect(bestSellers.getByRole('listitem')).toHaveCount(report.top_products.length);
  await expect(bestSellers.getByRole('listitem').first()).toContainText(report.top_products[0].name);
  await expect(bestSellers.getByRole('listitem').first()).toContainText(`الكمية المباعة · ${report.top_products[0].sold_count}`);

  // One branch: its refunds on online orders are owed back, not deducted.
  const downtown = report.returns.find((item: { store: { name: string } }) => item.store.name === 'Damascene Art Downtown').store;
  const filtered = browser.waitForResponse(new RegExp(`/api/admin/reports/financial\\?.*store_id=${downtown.id}(&|$)`));
  await main.getByLabel('المتجر', { exact: true }).selectOption({ value: String(downtown.id) });
  expect((await filtered).status).toBe(200);
  await expect(browser).toHaveURL(new RegExp(`storeId=${downtown.id}(&|$)`));
  await expect(summary).toContainText('دفعه الفرع عن مرتجعات أونلاين');
  await expect(summary).toContainText('مستحق على الأونلاين، لا يُخصم');
});

test('sales keeps the selected preset during reload and usable presets after an error', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const period = main.getByRole('group', 'الفترة');
  const week = period.getByRole('button', 'آخر 7 أيام');
  const month = period.getByRole('button', 'هذا الشهر');
  await app.open('/reports?tab=sales');
  await expect(main.getByRole('region', 'ملخص الفترة')).toBeVisible();
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await browser.route('**/api/admin/reports/financial?**', async (route) => {
    await held;
    await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
  });
  try {
    await week.tap();
    await expect(main.getByText('جارٍ تحميل التقرير…')).toBeVisible();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await expect(period.getByRole('button', 'فترة أخرى')).toHaveAttribute('aria-pressed', 'false');
    await expect(main.getByLabel('من', { exact: true })).toHaveCount(0);
    await expect(main.getByLabel('إلى', { exact: true })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل البيانات.');
  await expect(week).toBeEnabled();
  await expect(month).toBeEnabled();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
});

test('old settlement links open the dues tab, whose board sorts every payment by its state', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  for (const link of ['/reports?section=settlements', '/reports?tab=sales&section=settlements', '/financial-reports?section=settlements']) {
    await app.open(link);
    await expect(main.getByRole('heading', 'مستحقّات الفروع', { level: 1, exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(browser).toHaveURL(/tab=settlements/);
    await expect(browser).not.toHaveURL(/section=/);
  }

  const settlements = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/branch-settlements', { credentials: 'include', headers: { Accept: 'application/json' } });
    return (await response.json()).data.settlements as { reference: string; status: string }[];
  });
  expect(settlements.length).toBeGreaterThan(0);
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
