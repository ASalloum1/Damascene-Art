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
      posted_at: '2026-11-18T11:00:00+03:00', recorded_by: 'Store Manager One',
    }, {
      id: 2, type: 'treasury_withdrawal', source_type: 'treasury_withdrawal', source_id: 7,
      signed_amount: '-10.00', direction: 'outgoing', amount: '10.00',
      posted_at: '2026-11-18T11:30:00+03:00', recorded_by: 'Admin User',
    }],
    counts: [],
  };
  const countRequestBodies = [];
  await browser.route(/\/api\/store-manager\/treasury/, async (route) => {
    const { pathname } = new URL(route.request.url);
    if (pathname === '/api/store-manager/treasury' && route.request.method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Treasury fixture', data: treasuryFixture } });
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

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'المبيعات والخزينة').tap();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
  await main.getByRole('tab', 'كشف الخزينة').tap();
  await expect(main.getByText('١٣٠ $', { exact: true })).toBeVisible();
  const movementRegion = main.getByRole('region', 'حركات الخزينة');
  await expect(movementRegion.getByText('pos_sale')).toBeVisible();
  await expect(movementRegion.getByText('سحب إلى خزينة الإدارة')).toBeVisible();
  await expect(movementRegion.getByText('10.00 $', { exact: true })).toBeVisible();

  await main.getByLabel('المبلغ الفعلي').fill('128.75');
  await expect(main.getByText(/الفرق المتوقع: -١\.٢٥ \$/)).toBeVisible();
  await main.getByRole('button', 'حفظ العدّ').tap();
  await expect(main.getByRole('region', 'سجل العدّ الفعلي')).toContainText('١٢٨.٧٥ $');
  await expect(screen.getByRole('alert')).toContainText('تم حفظ العدّ وإشعار مدير المتاجر بالفرق.');
  expect(countRequestBodies).toHaveLength(1);
  expect(countRequestBodies[0]).toEqual({ actual_amount: '128.75', expected_balance: '130.00' });
});
