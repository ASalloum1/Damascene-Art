import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('admin records counted cash before withdrawing and can record a zero count without a transfer', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const counts = [];
  const withdrawals = [];
  const branch = { id: 41, name: 'Damascus branch', kind: 'physical', cash_type: 'cash' };
  const online = { id: 42, name: 'Online store', kind: 'online', cash_type: 'cod' };

  await browser.route(/\/api\/admin\/treasury\/(management|counts|withdrawals)/, async (route) => {
    const request = route.request;
    const { pathname } = new URL(request.url);

    if (pathname === '/api/admin/treasury/management' && request.method === 'GET') {
      const transferred = withdrawals.length > 0;
      await route.fulfill({ status: 200, json: { message: 'Management treasury', data: {
        management: { id: 1, name: 'Management treasury', balance: transferred ? '80.00' : '0.00' },
        sites: [
          { store: branch, balance: transferred ? '20.00' : '100.00' },
          { store: online, balance: '40.00' },
        ],
        withdrawals: transferred ? [{
          id: 7, reference: 'TW-00000007', amount: '80.00', source_store: branch,
          management_balance_after: '80.00', withdrawn_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00',
        }] : [],
      } } });
      return;
    }

    if (pathname === '/api/admin/treasury/counts' && request.method === 'POST') {
      const payload = JSON.parse(request.postData || '{}');
      counts.push(payload);
      const id = counts.length;
      await route.fulfill({ status: 201, json: { message: 'Count recorded', data: {
        count: {
          id, store: payload.store_id === branch.id ? branch : online,
          actual_amount: payload.actual_amount,
          calculated_amount: payload.expected_balance,
          variance_amount: (Number(payload.actual_amount) - Number(payload.expected_balance)).toFixed(2),
          counted_at: '2026-12-03T10:00:00+03:00', counted_by: 'Admin User',
        }, replayed: false,
      } } });
      return;
    }

    if (pathname === '/api/admin/treasury/withdrawals' && request.method === 'POST') {
      withdrawals.push(JSON.parse(request.postData || '{}'));
      await route.fulfill({ status: 201, json: { message: 'Withdrawal recorded', data: { withdrawal: { id: 7 } } } });
      return;
    }

    await route.continue();
  });

  await app.open('/');
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('navigation').getByRole('button', 'إدارة الخزائن').tap();
  await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible();
  await expect(main.getByText('0.00 $', { exact: true })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('main > div')).backgroundColor)).toBe('rgb(255, 248, 240)');

  const branchRow = main.getByRole('row').filter({ hasText: branch.name });
  await branchRow.getByRole('button', 'سحب نقد').tap();
  const dialog = screen.getByRole('dialog');
  await expect(dialog).toContainText('100.00 $');
  await expect(dialog.getByRole('button', 'أقر باستلام المبلغ المعروض')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('treasury-withdrawal-arabic-light-modal');
  await dialog.getByText('تسجيل العدّ الفعلي (اختياري)', { exact: true }).tap();
  await dialog.getByLabel('النقد الفعلي قبل السحب').fill('80');
  await expect(dialog).toContainText('80.00 $');
  await expect(dialog).toContainText('20.00 $');
  await dialog.getByRole('button', 'أقر باستلام المبلغ المعروض').tap();

  await expect(main.getByText('تم تسجيل السحب وتحديث رصيد الخزانتين.', { exact: true })).toBeVisible();
  await expect(main.getByText('80.00 $', { exact: true })).toBeVisible();
  expect(counts).toHaveLength(1);
  expect(counts[0]).toMatchObject({ store_id: branch.id, actual_amount: '80.00', expected_balance: '100.00' });
  expect(withdrawals).toHaveLength(1);
  expect(withdrawals[0]).toMatchObject({ store_id: branch.id, mode: 'full', expected_balance: '100.00', cash_count_id: 1 });
  expect(withdrawals[0]).not.toHaveProperty('actual_amount');

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.restart();
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('navigation').getByRole('button', 'إدارة الخزائن').tap();
  await expect(main.getByRole('heading', 'Treasury Management', { level: 1 })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.adminTheme)).toBe('dark');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('main > div')).backgroundColor)).toBe('rgb(26, 31, 58)');
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  const onlineRow = main.getByRole('row').filter({ hasText: online.name });
  await onlineRow.getByRole('button', 'Withdraw cash').tap();
  const onlineDialog = screen.getByRole('dialog');
  await expect(onlineDialog.getByRole('button', 'I received the amount shown')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('treasury-withdrawal-english-dark-mobile-modal');
  await onlineDialog.getByText('Record a cash count (optional)', { exact: true }).tap();
  await onlineDialog.getByLabel('Physical cash before withdrawal').fill('0');
  await onlineDialog.getByRole('button', 'Record count only').tap();

  await expect(main.getByText('Cash count recorded. No withdrawal was made.', { exact: true })).toBeVisible();
  expect(counts).toHaveLength(2);
  expect(counts[1]).toMatchObject({ store_id: online.id, actual_amount: '0.00', expected_balance: '40.00' });
  expect(withdrawals).toHaveLength(1);
  expect(await browser.evaluate(() => document.body.dataset.adminTheme)).toBe('dark');
});
