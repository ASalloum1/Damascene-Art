import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('store manager previews a cash-count variance and keeps the count in the treasury detail', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');

  const treasuryFixture = {
    store: { id: 1, name: 'Damascene Art Downtown' },
    date: '2026-11-18',
    timezone: 'Asia/Damascus',
    as_of: '2026-11-18T12:00:00+03:00',
    opening_balance: '100.00',
    incoming_amount: '50.00',
    outgoing_amount: '20.00',
    calculated_balance: '130.00',
    movements: [{
      id: 1, type: 'pos_sale', source_type: 'in_store_sale', source_id: 1,
      signed_amount: '50.00', direction: 'incoming', amount: '50.00',
      posted_at: '2026-11-17T21:30:00Z', recorded_by: 'Store Manager One',
    }, {
      id: 2, type: 'treasury_withdrawal', source_type: 'treasury_withdrawal', source_id: 7,
      signed_amount: '-10.00', direction: 'outgoing', amount: '10.00',
      posted_at: '2026-11-18T11:30:00+03:00', recorded_by: 'Admin User',
    }, {
      id: 3, type: 'site_cash_funding', source_type: 'site_cash_funding', source_id: 8,
      signed_amount: '25.00', direction: 'incoming', amount: '25.00',
      posted_at: '2026-11-18T11:45:00+03:00', recorded_by: 'Admin User',
    }],
    management_movements: [{
      id: 'treasury_withdrawal-7', type: 'treasury_withdrawal', reference: 'TW-00000007',
      signed_amount: '-10.00', direction: 'outgoing', amount: '10.00',
      posted_at: '2026-11-18T11:30:00+03:00', recorded_by: 'Admin User', note: 'Cash collected',
    }, {
      id: 'site_cash_funding-8', type: 'site_cash_funding', reference: 'SF-00000008',
      signed_amount: '25.00', direction: 'incoming', amount: '25.00',
      posted_at: '2026-11-18T11:45:00+03:00', recorded_by: 'Admin User', note: 'Change float',
    }],
    counts: [],
  };
  const countRequestBodies = [];
  await browser.route(/\/api\/store-manager\/treasury/, async (route) => {
    const { pathname } = new URL(route.request.url);
    if (pathname === '/api/store-manager/treasury' && route.request.method === 'GET') {
      const requestedDate = new URL(route.request.url).searchParams.get('date') || '2026-11-19';
      const data = requestedDate === '2026-11-18'
        ? treasuryFixture
        : { ...treasuryFixture, date: requestedDate, management_movements: [] };
      await route.fulfill({ status: 200, json: { message: 'Treasury fixture', data } });
      return;
    }
    if (pathname === '/api/store-manager/treasury/counts' && route.request.method === 'POST') {
      const body = JSON.parse(route.request.postData ?? '{}');
      countRequestBodies.push(body);
      const count = {
        id: 51, store: treasuryFixture.store, actual_amount: body.actual_amount,
        calculated_amount: body.expected_balance, variance_amount: '-1.25',
        counted_at: '2026-11-18T12:00:00+03:00', counted_by: 'Store Manager One',
      };
      treasuryFixture.counts = [count];
      await route.fulfill({ status: 201, json: { message: 'Count saved', data: { count, notification_created: true } } });
      return;
    }
    await route.continue();
  });

  await openFromRail(screen, 'التقارير والإحصائيات');
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();
  await main.getByRole('tab', 'الخزينة', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
  await expect(main.getByLabel('تاريخ كشف الخزينة')).toHaveValue('2026-11-19');
  await main.getByLabel('تاريخ كشف الخزينة').fill('2026-11-18');
  await expect(main.getByText('$130', { exact: true })).toBeVisible();
  // The site heading names the store and the day, not the raw timezone id (#243, as on the Admin report).
  await expect(main.getByText('حركات الموقع', { exact: true })).toBeVisible();
  await expect(main.getByText('Asia/Damascus', { exact: false })).toHaveCount(0);
  const movementRegion = main.getByRole('region', 'حركات الخزينة');
  // Movement type and source read as labels, not raw keys (review item on #132).
  const saleRow = movementRegion.getByRole('row').filter({ hasText: 'فاتورة بيع حضوري مؤكدة' });
  await expect(saleRow).toContainText('بيع حضوري');
  await expect(saleRow).toContainText('18/11/2026 · 12:30 ص');
  await expect(movementRegion.getByText('pos_sale')).toHaveCount(0);
  await expect(movementRegion.getByText('سحب إلى خزينة الإدارة')).toHaveCount(0);
  await expect(movementRegion.getByText('تغذية من خزينة الإدارة')).toHaveCount(0);
  const managementMovementRegion = main.getByRole('region', 'حركات إدارية على الخزينة');
  await expect(managementMovementRegion.getByText('سحب إلى خزينة الإدارة')).toBeVisible();
  await expect(managementMovementRegion.getByText('تغذية من خزينة الإدارة')).toBeVisible();
  const withdrawalRow = managementMovementRegion.getByRole('row').filter({ hasText: 'TW-00000007' });
  const fundingRow = managementMovementRegion.getByRole('row').filter({ hasText: 'SF-00000008' });
  await expect(withdrawalRow.getByText('−$10.00', { exact: true })).toBeVisible();
  await expect(fundingRow.getByText('$25.00', { exact: true })).toBeVisible();
  await expect(withdrawalRow.getByText('Admin User')).toBeVisible();
  await expect(fundingRow.getByText('Admin User')).toBeVisible();
  await expect(withdrawalRow.getByText(/2026/)).toBeVisible();
  await expect(fundingRow.getByText(/2026/)).toBeVisible();

  await main.getByLabel('المبلغ الفعلي').fill('128.75');
  await expect(main.getByText(/الفرق المتوقع: −\$1\.25/)).toBeVisible();
  // In Arabic the minus of the negative difference is still drawn before the $, on the left (ADR 0037),
  // measured on screen rather than read from the text.
  const variance = await browser.evaluate(() => {
    const line = [...document.querySelectorAll('main p')].find((p) => p.textContent!.startsWith('الفرق المتوقع'))!;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const dollar = node.nodeValue!.indexOf('$');
      if (dollar < 1 || node.nodeValue![dollar - 1] !== '−') continue;
      const x = (at: number) => {
        const range = document.createRange();
        range.setStart(node!, at);
        range.setEnd(node!, at + 1);
        const box = range.getBoundingClientRect();
        return box.left + box.width / 2;
      };
      return { text: node.nodeValue, minusLeftOfDollar: x(dollar - 1) < x(dollar) };
    }
    return null;
  });
  expect(variance, 'a negative expected difference').not.toBeNull();
  expect(variance!.minusLeftOfDollar, `minus of ${variance!.text} drawn left of its $`).toBe(true);
  await main.getByRole('button', 'حفظ العدّ').tap();
  await expect(main.getByRole('region', 'سجل العدّ الفعلي')).toContainText('$128.75');
  await expect(screen.getByRole('alert')).toContainText('تم حفظ العدّ وإشعار مدير المتاجر بالفرق.');
  expect(countRequestBodies).toHaveLength(1);
  expect(countRequestBodies[0]).toEqual({ actual_amount: '128.75', expected_balance: '130.00' });

  await main.getByLabel('تاريخ كشف الخزينة').fill('2026-11-19');
  await expect(main.getByRole('region', 'حركات إدارية على الخزينة')).toHaveCount(0);

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await expect.poll(() => browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1'))).toBe('en');
  await browser.reload();
  await expect.poll(() => browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1'))).toBe('en');
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'Open menu').tap();
  await openFromRail(screen, 'Reports & Statistics');
  await main.getByRole('tab', 'Treasury', { exact: true }).tap();
  await main.getByLabel('تاريخ كشف الخزينة').fill('2026-11-18');
  const englishManagementMovementRegion = main.getByRole('region', 'Administration treasury movements').first();
  await expect(englishManagementMovementRegion).toBeVisible();
  await expect(englishManagementMovementRegion.getByText('−$10.00', { exact: true })).toBeVisible();
  await expect.poll(() => englishManagementMovementRegion.getAttribute('dir')).toBe('ltr');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[data-treasury-theme="dark"]')).backgroundColor)).toBe('rgb(37, 43, 74)');
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('store manager report nested tabs and filters persist across reload, back, and forward', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10_000 });

  await browser.route(/\/api\/store-manager\/(treasury|reports\/financial)/, async (route) => {
    const url = new URL(route.request.url);
    if (url.pathname === '/api/store-manager/treasury' && route.request.method === 'GET') {
      const date = url.searchParams.get('date') || '2026-11-19';
      await route.fulfill({
        status: 200,
        json: {
          message: 'Treasury',
          data: {
            store: { id: 1, name: 'Damascene Art Downtown' },
            date,
            timezone: 'Asia/Damascus',
            as_of: `${date}T12:00:00+03:00`,
            opening_balance: '100.00',
            incoming_amount: '50.00',
            outgoing_amount: '10.00',
            calculated_balance: '140.00',
            movements: [],
            counts: [],
          },
        },
      });
      return;
    }
    if (url.pathname === '/api/store-manager/reports/financial' && route.request.method === 'GET') {
      const from = url.searchParams.get('from') || '2026-11-18';
      const to = url.searchParams.get('to') || from;
      await route.fulfill({
        status: 200,
        json: {
          message: 'Report',
          data: {
            period: { today: '2026-11-18', from, to, timezone: 'Asia/Damascus' },
            settlement_balances_as_of: `${to}T12:00:00+03:00`,
            sales_by_channel: {
              online: { sales_amount: null, refunds_amount: '0.00', net_amount: null },
              in_store: { sales_amount: '85.30', refunds_amount: '0.00', net_amount: '85.30' },
            },
            sales: [],
            returns: [],
            settlements: [],
            receivables: [],
            expenses: { expense_total: '0.00', vendor_payment_total: '0.00', items: [] },
          },
        },
      });
      return;
    }
    await route.continue();
  });

  await openFromRail(screen, 'التقارير والإحصائيات');
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();

  const outerTablist = main.getByRole('tablist', 'أقسام التقارير والإحصائيات');
  await main.getByRole('tab', 'الخزينة', { exact: true }).tap();
  await expect(browser).toHaveURL(/\/store\/reports\?.*tab=treasury/);
  await expect(outerTablist.getByRole('tab', 'الخزينة')).toHaveAttribute('aria-selected', 'true');

  await main.getByLabel('تاريخ كشف الخزينة').fill('2026-11-18');
  await expect(browser).toHaveURL(/\/store\/reports\?.*tab=treasury/);
  await expect(browser).toHaveURL(/date=2026-11-18/);
  await expect(browser).toHaveTitle(/التقارير والإحصائيات/);

  await browser.reload();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(outerTablist.getByRole('tab', 'الخزينة')).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByLabel('تاريخ كشف الخزينة')).toHaveValue('2026-11-18');

  // Back returns to dashboard because tab/date updates used replaceState; Forward restores reports query.
  await app.back();
  await expect(browser).toHaveURL(/\/store\/?$/);
  await browser.forward();
  await expect(browser).toHaveURL(/\/store\/reports\?.*tab=treasury/);
  await expect(browser).toHaveURL(/date=2026-11-18/);
  await expect(outerTablist.getByRole('tab', 'الخزينة')).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByLabel('تاريخ كشف الخزينة')).toHaveValue('2026-11-18');

  // Nested returns section and date range persist across reload.
  await outerTablist.getByRole('tab', 'المبيعات', { exact: true }).tap();
  const refundsTab = main.getByRole('tab', /^مرتجعات أونلاين دفعها الفرع \(\d+\)$/);
  await refundsTab.tap();
  await expect(browser).toHaveURL(/tab=sales/);
  await expect(browser).toHaveURL(/section=returns/);
  await expect(outerTablist.getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  await main.getByRole('group', 'الفترة').getByRole('button', 'فترة أخرى').tap();
  await main.getByLabel('من', { exact: true }).fill('2026-11-10');
  await main.getByLabel('إلى', { exact: true }).fill('2026-11-15');
  await expect(browser).toHaveURL(/from=2026-11-10/);
  await expect(browser).toHaveURL(/to=2026-11-15/);

  await browser.reload();
  await expect(refundsTab).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await expect(main.getByLabel('من', { exact: true })).toHaveValue('2026-11-10');
  await expect(main.getByLabel('إلى', { exact: true })).toHaveValue('2026-11-15');
});
