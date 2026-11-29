import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function signIn(app, screen, main) {
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(credentials.user('admin').username);
  await screen.getByLabel('كلمة المرور').fill(credentials.user('admin').password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });
}

test('admin drills from a daily treasury site into the saved cash-count detail', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await signIn(app, screen, main);

  const count = {
    id: 52,
    store: { id: 1, name: 'Damascene Art Downtown' },
    actual_amount: '138.75',
    calculated_amount: '140.00',
    variance_amount: '-1.25',
    counted_at: '2026-11-18T12:00:00+03:00',
    counted_by: 'Store Manager One',
  };
  const dayTreasury = {
    store: count.store, date: '2026-11-18', timezone: 'Asia/Damascus',
    as_of: '2026-11-18T12:00:00+03:00', opening_balance: '100.00',
    incoming_amount: '50.00', outgoing_amount: '10.00', calculated_balance: '140.00',
    movements: [], counts: [count], latest_count: count,
  };
  await browser.route(/\/api\/admin\/(stores|reports\/financial|treasury)/, async (route) => {
    const { pathname } = new URL(route.request.url);
    if (pathname === '/api/admin/stores' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Sites', data: { stores: [{ id: 1, name: count.store.name, status: 'active' }] } } });
      return;
    }
    if (pathname === '/api/admin/reports/financial' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Report', data: {
        period: { from: '2026-11-18', to: '2026-11-18', timezone: 'Asia/Damascus' },
        settlement_balances_as_of: '2026-11-18T12:00:00+03:00',
        sales_by_channel: {
          online: { sales_amount: '500.25', refunds_amount: '100.10', net_amount: '400.15' },
          in_store: { sales_amount: '85.30', refunds_amount: '0.00', net_amount: '85.30' },
        }, sales: [], returns: [], settlements: [], receivables: [],
        expenses: { expense_total: '0.00', vendor_payment_total: '0.00', items: [] },
      } } });
      return;
    }
    if (pathname === '/api/admin/treasury/counts/52' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Count', data: { count } } });
      return;
    }
    if (pathname === '/api/admin/treasury/counts' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Counts', data: { counts: [count] } } });
      return;
    }
    if (pathname === '/api/admin/treasury' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Treasury', data: { sites: [dayTreasury] } } });
      return;
    }
    await route.continue();
  });

  await screen.getByRole('navigation').getByRole('button', 'المبيعات والخزينة').tap();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
  await main.getByRole('tab', 'الخزائن').tap();
  await expect(main.getByRole('heading', 'Damascene Art Downtown')).toBeVisible();
  await main.getByRole('button', 'عرض #52').tap();
  const detail = main.getByRole('article');
  await expect(detail.getByRole('heading', 'تفاصيل العدّ رقم 52')).toBeVisible();
  await expect(detail.getByText('١٣٨.٧٥ $', { exact: true })).toBeVisible();
  await expect(detail).toContainText('Store Manager One');
  await main.getByRole('tab', 'التسويات والمستحقات').tap();
  await expect(main.getByText(/الأرصدة وحالة التسويات الحالية حتى/)).toBeVisible();
});
