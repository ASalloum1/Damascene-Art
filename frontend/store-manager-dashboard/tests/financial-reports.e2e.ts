import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function signIn(app, screen, account) {
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
}

test('store manager previews a cash-count variance and keeps the count in the treasury detail', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await signIn(app, screen, credentials.user('manager'));

  const treasuryFixture = {
    store: { id: 1, name: 'Damascene Art Downtown' },
    date: '2026-11-18',
    timezone: 'Asia/Damascus',
    as_of: '2026-11-18T12:00:00+03:00',
    opening_balance: '100.00',
    incoming_amount: '50.00',
    outgoing_amount: '10.00',
    calculated_balance: '140.00',
    movements: [{
      id: 1, type: 'pos_sale', source_type: 'in_store_sale', source_id: 1,
      signed_amount: '50.00', direction: 'incoming', amount: '50.00',
      posted_at: '2026-11-18T11:00:00+03:00', recorded_by: 'Store Manager One',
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
  await expect(main.getByText('١٤٠ $', { exact: true })).toBeVisible();
  await expect(main.getByRole('region', 'حركات الخزينة').getByText('pos_sale')).toBeVisible();

  await main.getByLabel('المبلغ الفعلي').fill('138.75');
  await expect(main.getByText(/الفرق المتوقع: -١\.٢٥ \$/)).toBeVisible();
  await main.getByRole('button', 'حفظ العدّ').tap();
  await expect(main.getByRole('region', 'سجل العدّ الفعلي')).toContainText('١٣٨.٧٥ $');
  await expect(screen.getByRole('alert')).toContainText('تم حفظ العدّ وإشعار مدير المتاجر بالفرق.');
  expect(countRequestBodies).toHaveLength(1);
  expect(countRequestBodies[0]).toEqual({ actual_amount: '138.75', expected_balance: '140.00' });
});
