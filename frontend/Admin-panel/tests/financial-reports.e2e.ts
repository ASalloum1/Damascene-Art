import { openFromRail } from './support/navigation.ts';
import { choosePreference } from './support/account.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { salesOverview } from '../../tests/support/salesOverview.mjs';
import { signedMoney } from '../../tests/support/signedMoney.mjs';
import { signInStaff, staffXsrfToken } from './support/staffSignIn';
import { notificationsAnswer } from '../../tests/support/notificationsAnswer.mjs';

test('admin filters sales to the branch that paid an online refund', { session: 'admin' }, async ({ app, agent, browser, screen }) => {
  await app.open('/reports?tab=sales');
  const main = screen.getByRole('main');
  const downtown = await main.getByRole('option', /Damascene Art Downtown/).getAttribute('value');
  if (!downtown) throw new Error('Missing Downtown store ID');
  await agent.act('Filter the sales report to the {branch} store', { params: { branch: 'Damascene Art Downtown' } });
  await expect(browser).toHaveURL(new RegExp(`storeId=${downtown}(&|$)`));
  await expect(main.getByRole('region', 'ملخص الفترة')).toContainText('مستحق على الأونلاين، لا يُخصم');
});

test('admin can distinguish an in-store refund from an online payout in the branch summary', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('coast'));
  const invoice = await browser.evaluate(async (token: string) => {
    const pos = async (path: string, method = 'GET', body?: object) => {
      const response = await fetch('/api/store-manager/pos/' + path, {
        method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`POS ${path} failed (${response.status})`);
      return response.json();
    };
    const tab_id = crypto.randomUUID();
    await pos('draft/lease', 'POST', { tab_id });
    const [product] = (await pos('products?search=Mosaic%20Mirror')).data.products;
    const { revision } = await pos('draft/line', 'PUT', { tab_id, revision: 0, product_id: product.id, quantity: 1 });
    await pos('draft/review', 'POST', { tab_id, revision });
    const { sale } = await pos('draft/sale', 'POST', {
      tab_id, revision, confirmation_key: crypto.randomUUID(), prices: [], final_total: '40.00',
    });
    const { items } = (await pos('return-sales?invoice=' + sale.sale_number)).data;
    const draft = (await pos('returns', 'POST', {
      sale_id: sale.id, items: [{ sale_item_id: items[0].id, unit_ordinal: 1, outcome: 'sellable', amount: '12.50' }],
    })).data;
    return (await pos(`returns/${draft.id}/confirm`, 'POST', { revision: draft.revision })).data.sale_number;
  }, await staffXsrfToken(browser));
  await signInStaff(browser, credentials.user('admin'));
  await app.open('/reports?tab=sales&section=returns');
  const main = screen.getByRole('main');
  // An older link to the refunds opens them beside the page.
  const refunds = screen.getByRole('dialog', 'المبالغ المردودة');
  await expect(refunds.getByRole('row').filter({ hasText: invoice })).toContainText('$12.50');
  await refunds.getByRole('button', 'إغلاق').tap();
  await expect(refunds).toHaveCount(0);
  const store = main.getByLabel('المتجر', { exact: true });
  const coast = await store.getByRole('option', /Damascene Art Coast/).getAttribute('value');
  if (!coast) throw new Error('Missing Coast store ID');
  await store.selectOption({ value: coast });
  const summary = main.getByRole('region', 'ملخص الفترة');
  await expect(summary).toContainText('المبيعات الحضورية بعد المفاصلة');
  await agent.assert(
    'في ملخص الفترة، تسمية مبلغ $12.50 وإشارته توضحان أنه ردّ بيع يُخصم من المبيعات الحضورية، بينما مبلغ $20 المدفوع عن مرتجعات الأونلاين مستحقّ للفرع. اعتبر عرض $12.50 كبيع جديد أو عرض $20 كخصم خطأً.',
    { vision: true, timeout: 120_000 },
  );
  await expect(summary).toContainText('صافي المبيعات $27.50');
  await choosePreference(screen, 'اللغة', 'English');
  const english = main.getByRole('region', 'Period summary');
  await expect(english).toContainText('In-store sale refunds −$12.50');
  await expect(english).toContainText('Net sales $27.50');
  await choosePreference(screen, 'Language', 'العربية');
});

test('the refunds behind their figure follow the English preference, and Back closes them', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/reports');
  await choosePreference(screen, 'اللغة', 'English');
  const summary = screen.getByRole('main').getByRole('region', 'Period summary');
  await summary.getByRole('button', /^Refunds, by refund date: −\$/).tap();
  await expect(browser).toHaveURL(/open=refunds/);
  const refunds = screen.getByRole('dialog', 'Refunds');
  await expect(refunds.getByRole('columnheader', 'Refund recorded by')).toBeVisible();
  await browser.back();
  await expect(refunds).toHaveCount(0);
  await expect(browser).not.toHaveURL(/open=/);
  await choosePreference(screen, 'Language', 'العربية');
});

test('admin sees the treasury of every place that sells without selecting a branch', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/reports?tab=treasury');
  const main = screen.getByRole('main');
  for (const name of ['المتجر الإلكتروني', 'Damascene Art Downtown', 'Damascene Art Coast']) {
    await expect(main.getByRole('region', `خزينة ${name}`, { exact: true })).toBeVisible();
  }
  // The warehouse sells nothing and has no treasury (#404).
  await expect(main.getByRole('region', 'خزينة المستودع المركزي', { exact: true })).toHaveCount(0);
  // The seeded Downtown balance is negative. In Arabic its minus is still drawn before the $, on the
  // left (ADR 0037), measured on screen rather than read from the text.
  const [balance] = await browser.evaluate(signedMoney, 'section[aria-label="خزينة Damascene Art Downtown"] strong');
  expect(balance?.text, 'a negative Downtown balance').toMatch(/^−\$/);
  expect.soft(balance.sign, `side of the minus in ${balance.text}`).toBe('left');
});

test('admin drills from a daily treasury site into the saved cash-count detail', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const count = {
    id: 52,
    store: { id: 1, name: 'Damascene Art Downtown' },
    actual_amount: '138.75',
    calculated_amount: '140.00',
    variance_amount: '-1.25',
    counted_at: '2026-11-17T21:30:00+00:00', business_date: '2026-11-18',
    counted_by: 'Store Manager One',
  };
  const dayTreasury = {
    store: count.store, date: '2026-11-18', timezone: 'Asia/Damascus',
    as_of: '2026-11-18T12:00:00+03:00', opening_balance: '100.00',
    incoming_amount: '50.00', outgoing_amount: '10.00', calculated_balance: '140.00',
    movements: [], counts: [count], latest_count: count,
  };
  const treasuryRequests = [];
  const countListRequests = [];
  await browser.route(/\/api\/admin\/(stores|reports\/financial|treasury)/, async (route) => {
    const { pathname } = new URL(route.request.url);
    if (pathname === '/api/admin/stores' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Sites', data: { stores: [{ id: 1, name: count.store.name, status: 'active' }] } } });
      return;
    }
    if (pathname === '/api/admin/reports/financial' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Report', data: {
        period: { today: '2026-11-18', from: '2026-11-18', to: '2026-11-18', timezone: 'Asia/Damascus' },
        settlement_balances_as_of: '2026-11-18T12:00:00+03:00',
        sales_by_channel: {
          online: { sales_amount: '500.25', refunds_amount: '100.10', net_amount: '400.15' },
          in_store: { sales_amount: '85.30', refunds_amount: '0.00', net_amount: '85.30' },
        }, sales: [], returns: [], settlements: [], receivables: [],
        expenses: { expense_total: '0.00', vendor_payment_total: '0.00', items: [] },
        overview: salesOverview({ sales: '585.55', refunds: '100.10', net: '485.45' }),
      } } });
      return;
    }
    if (pathname === '/api/admin/treasury/counts/52' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Count', data: { count } } });
      return;
    }
    if (pathname === '/api/admin/treasury/counts' && route.request.method === 'GET') {
      countListRequests.push(route.request.url);
      await route.fulfill({ status: 200, json: { message: 'Counts', data: { counts: [count] } } });
      return;
    }
    if (pathname === '/api/admin/treasury' && route.request.method === 'GET') {
      treasuryRequests.push(route.request.url);
      await route.fulfill({ status: 200, json: { message: 'Treasury', data: { date: dayTreasury.date, sites: [dayTreasury] } } });
      return;
    }
    await route.continue();
  });

  await openFromRail(screen, 'التقارير والإحصائيات');
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();
  await main.getByRole('tab', 'الخزينة', { exact: true }).tap();
  await expect(main.getByRole('tab', 'الخزينة', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByRole('tab')).toHaveCount(3);
  await app.screenshot('spec127-admin-reports-one-tab-bar');
  await expect(main.getByRole('heading', 'Damascene Art Downtown')).toBeVisible();
  await expect(main.getByRole('status')).toBeHidden();
  await expect(main.getByLabel('تاريخ كشف الخزينة')).toHaveValue('18/11/2026');
  expect(new URL(countListRequests[0]).searchParams.get('from')).toBe('2026-11-18');
  const loadedTreasuryRequests = [...treasuryRequests];
  const loadedCountListRequests = [...countListRequests];
  await main.getByRole('button', 'عرض #52').tap();
  const detail = main.getByRole('article');
  await expect(detail.getByRole('heading', 'تفاصيل العدّ رقم 52')).toBeVisible();
  await expect(detail.getByText('$138.75', { exact: true })).toBeVisible();
  await expect(detail).toContainText('Store Manager One');
  await expect(main.getByRole('status')).toBeHidden();
  expect(treasuryRequests.slice(loadedTreasuryRequests.length).map((url) => new URL(url).searchParams.get('date'))).toEqual(['2026-11-18']);
  expect(countListRequests.slice(loadedCountListRequests.length).map((url) => new URL(url).searchParams.get('from'))).toEqual(['2026-11-18']);
  // Preserve old financial-summary bookmarks: the duplicate dues view now opens the dues tab.
  await app.open('/reports?tab=settlements&section=settlements');
  await expect(main.getByRole('heading', 'مستحقّات الفروع', { level: 2, exact: true })).toBeVisible();
  await expect(browser).toHaveURL(/tab=settlements/);
  await expect(browser).not.toHaveURL(/section=/);
});

test('admin opens a cash-count notification without first loading an unrelated treasury date', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const count = {
    id: 52,
    store: { id: 1, name: 'Damascene Art Downtown' },
    actual_amount: '138.75',
    calculated_amount: '140.00',
    variance_amount: '-1.25',
    counted_at: '2026-11-17T21:30:00+00:00', business_date: '2026-11-18',
    counted_by: 'Store Manager One',
  };
  const dayTreasury = {
    store: count.store, date: '2026-11-18', timezone: 'Asia/Damascus',
    as_of: '2026-11-18T12:00:00+03:00', opening_balance: '100.00',
    incoming_amount: '50.00', outgoing_amount: '10.00', calculated_balance: '140.00',
    movements: [], counts: [count], latest_count: count,
  };
  const untargetedTreasuryRequests = [];

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  await browser.route(/\/api\/admin\/notifications/, async (route) => {
    const url = new URL(route.request.url);
    if (route.request.method === 'GET' && url.pathname === '/api/admin/notifications') {
      await route.fulfill({ status: 200, json: notificationsAnswer(route.request.url, [{
        id: 99,
        title: 'تدقيق خزينة',
        description: 'تم حفظ عدّ نقدي جديد.',
        type: 'financial',
        timestamp: '2026-11-18T12:00:00+03:00',
        read: false,
        link: '/admin/financial-reports?countId=52',
      }]) });
      return;
    }
    if (route.request.method === 'POST' && url.pathname === '/api/admin/notifications/99/read') {
      await route.fulfill({ status: 200, json: { message: 'Read', data: [] } });
      return;
    }
    await route.continue();
  });

  await browser.route(/\/api\/admin\/(stores|treasury)/, async (route) => {
    const url = new URL(route.request.url);
    if (url.pathname === '/api/admin/stores' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Sites', data: { stores: [{ id: 1, name: count.store.name, status: 'active' }] } } });
      return;
    }
    if (url.pathname === '/api/admin/treasury/counts/52' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Count', data: { count } } });
      return;
    }
    if (url.pathname === '/api/admin/treasury/counts' && route.request.method === 'GET') {
      const params = url.searchParams;
      if (params.get('from') !== '2026-11-18' || params.get('to') !== '2026-11-18' || params.get('store_id') !== '1') {
        untargetedTreasuryRequests.push(url.pathname + url.search);
      }
      await route.fulfill({ status: 200, json: { message: 'Counts', data: { counts: [count] } } });
      return;
    }
    if (url.pathname === '/api/admin/treasury' && route.request.method === 'GET') {
      const params = url.searchParams;
      if (params.get('date') !== '2026-11-18' || params.get('store_id') !== '1') {
        untargetedTreasuryRequests.push(url.pathname + url.search);
      }
      await route.fulfill({ status: 200, json: { message: 'Treasury', data: { date: dayTreasury.date, sites: [dayTreasury] } } });
      return;
    }
    await route.continue();
  });

  await screen.getByRole('button', /^الإشعارات/).tap();
  const notificationsDialog = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(notificationsDialog).toBeVisible();
  await notificationsDialog.getByRole('button', /تدقيق خزينة/).tap();
  await expect(main.getByRole('heading', 'تفاصيل العدّ رقم 52')).toBeVisible({ timeout: 10_000 });
  expect(untargetedTreasuryRequests).toEqual([]);
});

test('admin report nested tabs, filters, and direct countId query persist across reload and history', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const count = {
    id: 52,
    store: { id: 3, name: 'Damascene Art Downtown' },
    actual_amount: '138.75',
    calculated_amount: '140.00',
    variance_amount: '-1.25',
    counted_at: '2026-11-17T21:30:00+00:00', business_date: '2026-11-18',
    counted_by: 'Store Manager One',
  };
  const untargetedOnDirectCount = [];
  let watchingDirectCount = false;

  await browser.route(/\/api\/admin\/(stores|reports\/financial|treasury)/, async (route) => {
    const url = new URL(route.request.url);
    if (url.pathname === '/api/admin/stores' && route.request.method === 'GET') {
      await route.fulfill({
        status: 200,
        json: {
          message: 'Sites',
          data: {
            stores: [
              { id: 3, name: 'Damascene Art Downtown', status: 'active' },
              { id: 2, name: 'Online Store', status: 'active' },
            ],
          },
        },
      });
      return;
    }
    if (url.pathname === '/api/admin/reports/financial' && route.request.method === 'GET') {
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
              online: { sales_amount: '500.25', refunds_amount: '100.10', net_amount: '400.15' },
              in_store: { sales_amount: '85.30', refunds_amount: '0.00', net_amount: '85.30' },
            },
            sales: [],
            returns: [],
            settlements: [],
            receivables: [],
            expenses: { expense_total: '0.00', vendor_payment_total: '0.00', items: [] },
            overview: salesOverview({ sales: '585.55', refunds: '100.10', net: '485.45' }),
          },
        },
      });
      return;
    }
    if (url.pathname === '/api/admin/treasury/counts/52' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Count', data: { count } } });
      return;
    }
    if (url.pathname === '/api/admin/treasury/counts' && route.request.method === 'GET') {
      if (watchingDirectCount && (url.searchParams.get('from') !== '2026-11-18' || url.searchParams.get('store_id') !== '3')) {
        untargetedOnDirectCount.push(url.pathname + url.search);
      }
      await route.fulfill({ status: 200, json: { message: 'Counts', data: { counts: [count] } } });
      return;
    }
    if (url.pathname === '/api/admin/treasury' && route.request.method === 'GET') {
      const date = url.searchParams.get('date') || '2026-11-19';
      if (watchingDirectCount && (date !== '2026-11-18' || url.searchParams.get('store_id') !== '3')) {
        untargetedOnDirectCount.push(url.pathname + url.search);
      }
      await route.fulfill({
        status: 200,
        json: {
          message: 'Treasury',
          data: {
            date,
            sites: [{
              store: count.store,
              date,
              timezone: 'Asia/Damascus',
              as_of: `${date}T12:00:00+03:00`,
              opening_balance: '100.00',
              incoming_amount: '50.00',
              outgoing_amount: '10.00',
              calculated_balance: '140.00',
              movements: [],
              counts: [count],
              latest_count: count,
            }],
          },
        },
      });
      return;
    }
    await route.continue();
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await openFromRail(screen, 'التقارير والإحصائيات');
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();

  const outerTablist = main.getByRole('tablist', 'أقسام التقارير والإحصائيات');
  await main.getByRole('tab', 'الخزينة', { exact: true }).tap();
  await expect(browser).toHaveURL(/\/reports\?.*tab=treasury/);
  await expect(outerTablist.getByRole('tab', 'الخزينة')).toHaveAttribute('aria-selected', 'true');

  await main.getByLabel('تاريخ كشف الخزينة').fill('18/11/2026');
  await main.getByLabel('المتجر', { exact: true }).selectOption({ value: '3' });
  await expect(browser).toHaveURL(/date=2026-11-18/);
  await expect(browser).toHaveURL(/storeId=3/);
  await expect(browser).toHaveTitle(/التقارير والإحصائيات/);

  await browser.reload();
  await expect(main.getByRole('tab', 'الخزينة', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await expect(outerTablist.getByRole('tab', 'الخزينة')).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByLabel('تاريخ كشف الخزينة')).toHaveValue('18/11/2026');
  await expect(main.getByLabel('المتجر', { exact: true })).toHaveValue('3');

  // Back returns to dashboard; Forward returns to persisted treasury filters.
  await app.back();
  await expect(browser).toHaveURL(/\/$/);
  await browser.forward();
  await expect(browser).toHaveURL(/\/reports\?.*tab=treasury/);
  await expect(browser).toHaveURL(/date=2026-11-18/);
  await expect(browser).toHaveURL(/storeId=3/);

  // Direct ?countId=52 query (without tab) opens Treasury, shows count detail, and makes zero untargeted requests.
  watchingDirectCount = true;
  await app.open('/reports?countId=52');
  await expect(main.getByRole('heading', 'تفاصيل العدّ رقم 52')).toBeVisible({ timeout: 10_000 });
  await expect(outerTablist.getByRole('tab', 'الخزينة')).toHaveAttribute('aria-selected', 'true');
  await expect(browser).toHaveURL(/tab=treasury/);
  await expect(browser).toHaveURL(/countId=52/);
  expect(untargetedOnDirectCount).toEqual([]);
});

// #243: the treasury report names each movement and its source in Arabic, and the site heading
// shows the day and time without the server's raw timezone name.
test('the treasury report shows Arabic movement names and no raw timezone', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const store = { id: 1, name: 'Damascene Art Downtown' };
  const movement = (id: number, type: string, direction: string, sourceType: string) => ({
    id, type, direction, amount: '25.00', source_type: sourceType,
    posted_at: '2026-11-17T21:30:00Z', recorded_by: 'Admin User',
  });
  const dayTreasury = {
    store, date: '2026-11-18', timezone: 'Asia/Damascus', as_of: '2026-11-18T12:00:00+03:00',
    opening_balance: '100.00', incoming_amount: '25.00', outgoing_amount: '50.00', calculated_balance: '75.00',
    movements: [
      movement(1, 'treasury_withdrawal', 'outgoing', 'treasury_withdrawal'),
      movement(2, 'site_cash_funding', 'incoming', 'site_cash_funding'),
      { ...movement(3, 'pos_return_refund', 'outgoing', 'in_store_sale_return'), signed_amount: '-25.00' },
    ],
    counts: [], latest_count: null,
  };
  await browser.route(/\/api\/admin\/(stores|treasury)/, async (route) => {
    const { pathname } = new URL(route.request.url);
    if (route.request.method !== 'GET') {
      await route.continue();
      return;
    }
    if (pathname === '/api/admin/stores') {
      await route.fulfill({ status: 200, json: { message: 'Sites', data: { stores: [{ ...store, status: 'active' }] } } });
      return;
    }
    if (pathname === '/api/admin/treasury/counts') {
      await route.fulfill({ status: 200, json: { message: 'Counts', data: { counts: [] } } });
      return;
    }
    if (pathname === '/api/admin/treasury') {
      await route.fulfill({ status: 200, json: { message: 'Treasury', data: { date: dayTreasury.date, sites: [dayTreasury] } } });
      return;
    }
    await route.continue();
  });

  await app.open('/reports?tab=treasury&date=2026-11-18');
  await expect(main.getByRole('tab', 'الخزينة', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const site = main.getByRole('region', `خزينة ${store.name}`);
  await expect(site.getByRole('heading', store.name)).toBeVisible({ timeout: 10_000 });
  const movements = site.getByRole('region', `حركات خزينة ${store.name}`);
  await expect(movements).toContainText('سحب إلى خزينة الإدارة');
  await expect(movements).toContainText('تغذية من خزينة الإدارة');
  await expect(movements).toContainText('18/11/2026 · 12:30 ص');
  await expect(site).toContainText('حتى 12:00 م');
  await expect(movements).toContainText('خزينة الإدارة');
  await expect(site).not.toContainText(/treasury_withdrawal|site_cash_funding/);
  await expect(site).not.toContainText('Asia/Damascus');
  await expect(movements).toContainText('ردّ بيع الفرع');
  await expect(movements).toContainText('إرجاع بيع الفرع');
  await choosePreference(screen, 'اللغة', 'English');
  const refund = main.getByRole('row').filter({ hasText: 'In-store sale refund' });
  await expect(refund).toContainText('In-store sale return');
  await expect(refund).toContainText('−$25');
  await choosePreference(screen, 'Language', 'العربية');
});
