import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';

// Ticket #116: variance adjustment and movement reversal on Treasury Management.
// A stateful API double keeps balances, counts, adjustments and reversals consistent so the
// page's requests and the resulting states can be asserted exactly, with no model steps.
type Site = { id: number; name: string; kind: string; cash_type: string };

const POSTED_AT = '2026-12-03T10:00:00+03:00';

function money(value: number) {
  return value.toFixed(2);
}

function createTreasuryDouble(seed?: (state: any) => void) {
  const branch: Site = { id: 41, name: 'Damascus branch', kind: 'physical', cash_type: 'cash' };
  const online: Site = { id: 42, name: 'Online store', kind: 'online', cash_type: 'cod' };
  const sites = [branch, online];
  const state = {
    management: 50,
    balances: new Map<number, number>([[branch.id, 100], [online.id, 40]]),
    counts: [] as any[],
    adjustments: [] as any[],
    withdrawals: [] as any[],
    reversals: [] as any[],
    posts: [] as { pathname: string; payload: any }[],
  };
  let movementId = 100;
  seed?.(state);

  const activeAdjustment = (countId: number) => state.adjustments.find((adjustment) => adjustment.count_id === countId && !adjustment.reversed_by);
  const latestCount = (storeId: number) => [...state.counts].reverse().find((count) => count.store.id === storeId) || null;

  function adjustmentPayload(adjustment: any) {
    if (!adjustment) return null;
    return {
      id: adjustment.id, reference: adjustment.reference, movement_id: adjustment.movement_id,
      variance_amount: money(adjustment.variance), reason: adjustment.reason, posted_at: adjustment.posted_at ?? POSTED_AT,
    };
  }

  function countStatus(storeId: number) {
    const count = latestCount(storeId);
    if (!count) return { state: 'none', current_diff: null };
    const balance = state.balances.get(storeId)!;
    const adjusted = activeAdjustment(count.id);
    const linked = state.withdrawals.filter((withdrawal) => withdrawal.cash_count_id === count.id && !withdrawal.reversed_by)
      .reduce((sum, withdrawal) => sum + withdrawal.amount, 0);
    const book = (adjusted ? Number(count.actual_amount) : Number(count.calculated_amount)) - linked;
    const diff = Number(count.actual_amount) - linked - balance;
    if (book !== balance) return { state: 'stale', current_diff: money(diff) };
    return diff === 0 ? { state: 'matched', current_diff: '0.00' } : { state: 'mismatch', current_diff: money(diff) };
  }

  function managementPayload() {
    const movements = [
      ...state.withdrawals.map((withdrawal) => ({
        id: withdrawal.id, type: 'treasury_withdrawal', source_type: 'treasury_withdrawal', reference: withdrawal.reference,
        movement_id: withdrawal.management_movement_id, reversed_by: withdrawal.reversed_by, amount: money(withdrawal.amount),
        signed_amount: money(withdrawal.amount), balance_after: money(withdrawal.management_after), store: withdrawal.store,
        recorded_by: 'Admin User', note: withdrawal.note, posted_at: POSTED_AT,
      })),
      ...state.reversals.filter((reversal) => reversal.management_signed !== null).map((reversal) => ({
        id: reversal.id, type: 'movement_reversal', source_type: 'treasury_movement_reversal', reference: reversal.reference,
        movement_id: null, reversed_by: null, original_reference: reversal.original_reference, amount: money(Math.abs(reversal.management_signed)),
        signed_amount: money(reversal.management_signed), balance_after: money(reversal.management_after), store: reversal.store,
        recorded_by: 'Admin User', note: reversal.reason, posted_at: POSTED_AT,
      })),
    ];
    return {
      management: { id: 1, name: 'Management treasury', balance: money(state.management) },
      sites: sites.map((store) => {
        const count = latestCount(store.id);
        return {
          store,
          balance: money(state.balances.get(store.id)!),
          latest_count: count ? { ...count, adjustment_reference: activeAdjustment(count.id)?.reference ?? null, adjustment: adjustmentPayload(activeAdjustment(count.id)) } : null,
          cash_count_status: countStatus(store.id),
        };
      }),
      withdrawals: [],
      movements,
      spending_summary: { by_category: { salaries: '0.00', owner_draw: '0.00', general_admin: '0.00', other: '0.00' }, total: '0.00' },
    };
  }

  function statementPayload(storeId: number) {
    const store = sites.find((site) => site.id === storeId)!;
    const rows = [
      ...state.adjustments.filter((adjustment) => adjustment.store.id === storeId).map((adjustment) => ({
        id: `treasury_variance_adjustment-${adjustment.id}`, type: 'treasury_variance_adjustment', reference: adjustment.reference,
        movement_id: adjustment.movement_id, reversed_by: adjustment.reversed_by, signed_amount: money(adjustment.variance),
        amount: money(Math.abs(adjustment.variance)), posted_at: adjustment.posted_at ?? POSTED_AT, recorded_by: 'Admin User', note: adjustment.reason,
      })),
      ...state.withdrawals.filter((withdrawal) => withdrawal.store.id === storeId).map((withdrawal) => ({
        id: `treasury_withdrawal-${withdrawal.id}`, type: 'treasury_withdrawal', reference: withdrawal.reference,
        movement_id: withdrawal.store_movement_id, reversed_by: withdrawal.reversed_by, signed_amount: money(-withdrawal.amount),
        amount: money(withdrawal.amount), posted_at: POSTED_AT, recorded_by: 'Admin User', note: withdrawal.note,
      })),
      ...state.reversals.filter((reversal) => reversal.store?.id === storeId).map((reversal) => ({
        id: `treasury_movement_reversal-${reversal.id}`, type: 'movement_reversal', reference: reversal.reference,
        movement_id: null, reversed_by: null, reverses_reference: reversal.original_reference, signed_amount: money(reversal.store_signed),
        amount: money(Math.abs(reversal.store_signed)), posted_at: POSTED_AT, recorded_by: 'Admin User', note: reversal.reason,
      })),
    ];
    const balance = state.balances.get(storeId)!;
    return {
      store: { id: store.id, name: store.name }, date: '2026-12-03', timezone: 'Asia/Damascus', as_of: POSTED_AT,
      opening_balance: '0.00', incoming_amount: money(Math.max(balance, 0)), outgoing_amount: '0.00', calculated_balance: money(balance),
      movements: [], management_movements: rows, counts: [], latest_count: latestCount(storeId),
    };
  }

  // The statement ("كشف") is the workbench site audit popup, fed by the Admin dashboard payload.
  function dashboardPayload() {
    const managementRows = (storeId: number) => statementPayload(storeId).management_movements.map((row: any) => ({
      ...row, direction: Number(row.signed_amount) >= 0 ? 'incoming' : 'outgoing', time: '10:00',
    }));
    const workbenchSites = sites.map((store) => {
      const rows = managementRows(store.id);
      const balance = money(state.balances.get(store.id)!);
      const net = money(rows.reduce((sum: number, row: any) => sum + Number(row.signed_amount), 0));
      const treasury = store.kind === 'online'
        ? { kind: 'online', opening_balance: balance, recorded_cash_inflows: '0.00', direct_shipping_refunds: '0.00', operating_expenses: '0.00', other_non_settlement_outflows: '0.00', subtotal_before_branch_settlements: balance, settlement_payments_today: [], paid_to_branches_today: '0.00' }
        : { kind: 'branch', opening_balance: money(Number(balance) - Number(net)), pos_sales: '0.00', other_branch_inflows: '0.00', pos_returns: '0.00', net_pos_sales: '0.00', operating_expenses: '0.00', other_branch_outflows: '0.00', branch_subtotal_before_online: money(Number(balance) - Number(net)), online_settlements_received: '0.00', online_returns_paid: '0.00', net_online_impact: '0.00' };
      return {
        store_id: store.id, store_name: store.name, kind: store.kind === 'online' ? 'online' : 'branch',
        sales: { today_sales: '0.00' }, receivables: { receivable_amount: '0.00' },
        treasury: { ...treasury, net_management_impact: net, management_movements: rows, total_inflows: '0.00', total_outflows: '0.00', calculated_balance: balance },
        latest_count: latestCount(store.id), cash_count_status: { state: 'none' },
        movements: rows.map((row: any, index: number) => {
          const [type, sourceId] = String(row.id).split(/-(?=\d+$)/);
          return { id: 900 + index, type, source_id: Number(sourceId), reference: row.reference, time: '10:00', direction: row.direction, amount: row.amount, description_ar: row.type, description_en: row.type };
        }),
      };
    });
    return {
      scope: 'admin', business_date: '2026-12-03',
      workbench: { role: 'admin', business_date: '2026-12-03', tasks: [], sites: workbenchSites, receivables: [], totals: { combined_treasury: '0.00', total_receivables: '0.00' } },
    };
  }

  async function handle(route: any) {
    const request = route.request;
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;
    const reply = (status: number, data: any, message = 'ok') => route.fulfill({ status, json: { message, data } });

    if (method === 'GET' && pathname === '/api/admin/treasury/management') return reply(200, managementPayload());
    if (method === 'GET' && pathname === '/api/admin/dashboard') return reply(200, dashboardPayload());
    if (method !== 'POST') return route.continue();

    const payload = JSON.parse(request.postData || '{}');
    state.posts.push({ pathname, payload });

    if (pathname === '/api/admin/treasury/counts') {
      const store = sites.find((site) => site.id === payload.store_id)!;
      const count = {
        id: state.counts.length + 1, store: { id: store.id, name: store.name }, actual_amount: payload.actual_amount,
        calculated_amount: payload.expected_balance, variance_amount: money(Number(payload.actual_amount) - Number(payload.expected_balance)),
        counted_at: POSTED_AT, counted_by: 'Admin User',
      };
      state.counts.push(count);
      return reply(201, { count, replayed: false });
    }

    if (pathname === '/api/admin/treasury/variance-adjustments') {
      const count = state.counts.find((candidate) => candidate.id === payload.count_id);
      if (latestCount(count.store.id)?.id !== count.id) return reply(409, null, 'Only the latest cash count can be adjusted.');
      if (activeAdjustment(count.id)) return reply(409, null, 'This cash count variance has already been adjusted.');
      const before = state.balances.get(count.store.id)!;
      if (money(before) !== payload.expected_balance) return reply(409, null, 'The site treasury balance changed.');
      const variance = Number(count.variance_amount);
      state.balances.set(count.store.id, before + variance);
      const adjustment = {
        id: state.adjustments.length + 1, reference: `VA-${String(state.adjustments.length + 1).padStart(8, '0')}`,
        count_id: count.id, store: count.store, variance, reason: payload.reason, movement_id: (movementId += 1), reversed_by: null,
      };
      state.adjustments.push(adjustment);
      return reply(201, { adjustment: { id: adjustment.id, reference: adjustment.reference, variance_amount: money(variance), site_balance_before: money(before), site_balance_after: money(before + variance) }, replayed: false });
    }

    if (pathname === '/api/admin/treasury/withdrawals') {
      const store = sites.find((site) => site.id === payload.store_id)!;
      const before = state.balances.get(store.id)!;
      if (money(before) !== payload.expected_balance) return reply(409, null, 'The treasury balance changed.');
      const count = state.counts.find((candidate) => candidate.id === payload.cash_count_id);
      const amount = payload.mode === 'partial' ? Number(payload.amount) : (count ? Number(count.actual_amount) : before);
      state.balances.set(store.id, before - amount);
      state.management += amount;
      const withdrawal = {
        id: state.withdrawals.length + 1, reference: `TW-${String(state.withdrawals.length + 1).padStart(8, '0')}`, store,
        amount, cash_count_id: payload.cash_count_id ?? null, note: payload.note ?? null, management_after: state.management,
        store_movement_id: (movementId += 1), management_movement_id: (movementId += 1), reversed_by: null,
      };
      state.withdrawals.push(withdrawal);
      return reply(201, { withdrawal: { id: withdrawal.id, reference: withdrawal.reference, amount: money(amount) }, replayed: false });
    }

    if (pathname === '/api/admin/treasury/reversals') {
      const withdrawal = state.withdrawals.find((candidate) => [candidate.store_movement_id, candidate.management_movement_id].includes(payload.movement_id));
      const adjustment = state.adjustments.find((candidate) => candidate.movement_id === payload.movement_id);
      const original = withdrawal || adjustment;
      if (original.reversed_by) return reply(409, null, 'This treasury operation has already been reversed.');
      const store = original.store;
      const storeSigned = withdrawal ? withdrawal.amount : -adjustment.variance;
      const managementSigned = withdrawal ? -withdrawal.amount : null;
      if (money(state.balances.get(store.id)!) !== payload.store_expected_balance) return reply(409, null, 'The site treasury balance changed.');
      if (managementSigned !== null && money(state.management) !== payload.management_expected_balance) return reply(409, null, 'The management treasury balance changed.');
      state.balances.set(store.id, state.balances.get(store.id)! + storeSigned);
      if (managementSigned !== null) state.management += managementSigned;
      const reversal = {
        id: state.reversals.length + 1, reference: `TR-${String(state.reversals.length + 1).padStart(8, '0')}`,
        original_reference: original.reference, store, store_signed: storeSigned, management_signed: managementSigned,
        management_after: state.management, reason: payload.reason,
      };
      original.reversed_by = reversal.reference;
      state.reversals.push(reversal);
      return reply(201, { reversal: { id: reversal.id, reference: reversal.reference }, replayed: false });
    }

    return route.continue();
  }

  return { branch, online, state, handle };
}

async function openTreasury(app: any, screen: any, english = false) {
  const main = screen.getByRole('main');
  if (english) {
    await app.restart();
    await screen.getByRole('button', 'Open menu').tap();
  } else {
    await app.open('/');
    await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  }
  await screen.getByRole('navigation').getByRole('link', english ? 'Treasury Management' : 'إدارة الخزائن').tap();
  await expect(main.getByRole('heading', english ? 'Treasury Management' : 'إدارة الخزائن', { level: 1 })).toBeVisible();
  return main;
}

test('admin closes a counted surplus with a reasoned adjustment and withdraws the counted cash', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const double = createTreasuryDouble();
  await browser.route(/\/api\/admin\/(treasury|dashboard)(\/|\?|$)/, double.handle);
  await browser.setViewport({ width: 1280, height: 900 });
  const main = await openTreasury(app, screen);

  const branchRow = main.getByRole('row').filter({ hasText: double.branch.name });
  await expect(branchRow).toContainText('بلا عدّ');
  await branchRow.getByRole('button', 'سحب نقد').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByText('+ تسجيل عدّ فعلي أو فرق جرد', { exact: true }).tap();
  await dialog.getByLabel('المبلغ المعدود فعلياً في الصندوق').fill('120');
  await expect(dialog.getByText('فرق زيادة $20 عن المحسوب ($100).', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('alert')).toContainText('أغلق الفرق بتسوية');
  await expect(dialog.getByTestId('confirm-withdraw-btn')).toBeDisabled();

  await dialog.getByRole('checkbox', /إغلاق الفرق بتسوية رصيد المتجر/).tap();
  await expect(dialog.getByTestId('confirm-withdraw-btn')).toBeDisabled();
  await expect(dialog.getByText('اكتب سبب الفرق قبل التأكيد.', { exact: true })).toBeVisible();
  await dialog.getByLabel('سبب الفرق (إلزامي)').fill('Unrecorded cash sale');
  await expect(dialog.getByTestId('withdraw-preview-mgmt')).toHaveText('$170');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-withdrawal-variance-closure-arabic-light-1280');
  await dialog.getByRole('button', 'تأكيد سحب $120 من Damascus branch').tap();

  await expect(main.getByText('تم تسجيل تسوية فرق الجرد والسحب وتحديث رصيد الخزانتين.', { exact: true })).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(double.state.posts.map((post) => post.pathname)).toEqual([
    '/api/admin/treasury/counts',
    '/api/admin/treasury/variance-adjustments',
    '/api/admin/treasury/withdrawals',
  ]);
  expect(double.state.posts[1].payload).toMatchObject({ count_id: 1, expected_balance: '100.00', reason: 'Unrecorded cash sale' });
  expect(double.state.posts[2].payload).toMatchObject({ store_id: 41, mode: 'full', expected_balance: '120.00', cash_count_id: 1 });
  await expect(branchRow).toContainText('$0');
  await expect(branchRow).toContainText(/مسوّى · \s*VA-00000001/);
  await expect(main.getByRole('region', 'إدارة الخزائن')).toContainText('$170');

  // Reversing the +20 surplus adjustment would push the emptied store below zero: blocked before posting.
  await branchRow.getByRole('button', 'عكس التسوية').tap();
  const reverseDialog = screen.getByRole('dialog');
  await expect(reverseDialog.getByTestId('reversal-store-effect')).toHaveText('−$20 ($0 → −$20)');
  await expect(reverseDialog.getByRole('alert')).toContainText('تعذّر العكس: رصيد Damascus branch ($0) غير كافٍ لخصم $20');
  expect.soft(await growingNoteProblems(browser, reverseDialog.getByLabel('سبب القيد العكسي (إلزامي)'))).toEqual([]);
  await reverseDialog.getByLabel('سبب القيد العكسي (إلزامي)').fill('Surplus was a miscount');
  await expect(reverseDialog.getByRole('button', 'تثبيت القيد العكسي لـ VA-00000001')).toBeDisabled();
  await reverseDialog.getByRole('button', 'إلغاء').tap();
  expect(double.state.posts).toHaveLength(3);
});

test('admin reverses a withdrawal from the ledger and a variance adjustment from the store statement', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const double = createTreasuryDouble();
  await browser.route(/\/api\/admin\/(treasury|dashboard)(\/|\?|$)/, double.handle);
  await browser.setViewport({ width: 1280, height: 900 });
  const main = await openTreasury(app, screen);

  // A deferred shortage: count 70 against 100, withdraw only the counted cash, close later.
  const branchRow = main.getByRole('row').filter({ hasText: double.branch.name });
  await branchRow.getByRole('button', 'سحب نقد').tap();
  let dialog = screen.getByRole('dialog');
  await dialog.getByText('+ تسجيل عدّ فعلي أو فرق جرد', { exact: true }).tap();
  await dialog.getByLabel('المبلغ المعدود فعلياً في الصندوق').fill('70');
  await expect(dialog.getByText('فرق نقص $30 عن المحسوب ($100). يدخل خزينة الإدارة المبلغ المستلم فعلياً فقط.', { exact: true })).toBeVisible();
  await expect(dialog.getByText('سيبقى فرق العدّ ظاهراً في الرصيد الدفتري حتى تُسجّل تسوية مسبّبة.', { exact: true })).toBeVisible();
  await dialog.getByRole('button', 'تأكيد سحب $70 من Damascus branch').tap();
  await expect(main.getByText('تم تسجيل السحب وتحديث رصيد الخزانتين.', { exact: true })).toBeVisible();
  await expect(branchRow).toContainText('$30');
  await expect(branchRow).toContainText('فرق −$30');

  await branchRow.getByRole('button', 'تسوية الفرق').tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog).toContainText('تسوية فرق جرد: Damascus branch');
  await expect(dialog.getByTestId('variance-balance-after')).toHaveText('$0');
  await expect(dialog.getByRole('button', 'تثبيت تسوية −$30')).toBeDisabled();
  await dialog.getByLabel('سبب الفرق (إلزامي)').fill('Shortage approved after review');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-deferred-variance-adjustment-arabic-light-1280');
  await dialog.getByRole('button', 'تثبيت تسوية −$30').tap();
  await expect(main.getByText('تم تسجيل تسوية فرق الجرد وإشعار مدير المتجر.', { exact: true })).toBeVisible();
  await expect(branchRow).toContainText(/مسوّى · \s*VA-00000001/);
  await expect(branchRow.getByRole('button', 'تسوية الفرق')).toHaveCount(0);

  // Reverse the withdrawal from the management ledger.
  await main.getByRole('tab', 'سجل خزينة الإدارة').tap();
  const ledger = main.getByRole('tabpanel', 'سجل خزينة الإدارة');
  await ledger.getByTestId('ledger-row-TW-00000001').getByRole('button', 'عكس حركة').tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog).toContainText('عكس حركة (TW-00000001)');
  await expect(dialog).toContainText('تبقى الحركة الأصلية محفوظة في السجل وتُضاف حركة عكسية جديدة تعدّل الرصيد.');
  await expect(dialog.getByTestId('reversal-management-effect')).toHaveText('−$70 ($120 → $50)');
  await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('+$70 ($0 → $70)');
  await expect(dialog.getByRole('button', 'تثبيت القيد العكسي لـ TW-00000001')).toBeDisabled();
  await dialog.getByLabel('سبب القيد العكسي (إلزامي)').fill('Cash returned to the drawer');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-reverse-withdrawal-arabic-light-1280');
  await dialog.getByRole('button', 'تثبيت القيد العكسي لـ TW-00000001').tap();
  await expect(main.getByText('تم تسجيل القيد العكسي للحركة TW-00000001 مع حفظ الحركة الأصلية في السجل.', { exact: true })).toBeVisible();
  await main.getByRole('tab', 'سجل خزينة الإدارة').tap();
  await expect(ledger.getByTestId('ledger-row-TW-00000001')).toContainText(/معكوسة\s*\(\s*TR-00000001\s*\)/);
  await expect(ledger.getByTestId('ledger-row-TW-00000001').getByRole('button', 'عكس حركة')).toHaveCount(0);
  await expect(ledger.getByTestId('ledger-row-TR-00000001')).toContainText('قيد عكسي');
  expect(double.state.posts.at(-1)).toMatchObject({ pathname: '/api/admin/treasury/reversals', payload: {
    movement_id: 102, store_expected_balance: '0.00', management_expected_balance: '120.00', reason: 'Cash returned to the drawer',
  } });

  // Reverse the variance adjustment from the store statement; the original stays visible.
  await main.getByRole('tab', /خزائن المتاجر/).tap();
  await branchRow.getByRole('button', 'كشف').tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog).toContainText('تدقيق وكشف خزينة: Damascus branch');
  await expect(dialog).toContainText('الحسابات اليومية ليوم 03/12/2026');
  await expect(dialog.getByTestId('audit-site-switcher').getByRole('option')).toHaveCount(2);
  await expect(dialog.getByTestId('audit-modal-withdraw-btn')).toBeVisible();
  await expect(dialog.getByTestId('conditional-admin-section')).toBeVisible();
  const adjustmentRow = dialog.getByTestId('management-movement-VA-00000001');
  await expect(adjustmentRow).toContainText('تسوية فرق جرد');
  await expect(dialog.getByTestId('management-movement-TW-00000001')).toContainText(/معكوسة\s*\(\s*TR-00000001\s*\)/);
  await dialog.getByTestId('cash-movements-toggle').tap();
  await expect(dialog.getByTestId('reverse-movement-TW-00000001')).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-store-statement-arabic-light-1280');
  await dialog.getByTestId('reverse-movement-VA-00000001').tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog).toContainText('عكس حركة (VA-00000001)');
  await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('+$30 ($70 → $100)');
  await expect(dialog.getByTestId('reversal-management-effect')).toHaveCount(0);
  await dialog.getByLabel('سبب القيد العكسي (إلزامي)').fill('Missing cash found in the safe');
  await dialog.getByRole('button', 'تثبيت القيد العكسي لـ VA-00000001').tap();
  await expect(main.getByText('تم تسجيل القيد العكسي للحركة VA-00000001 مع حفظ الحركة الأصلية في السجل.', { exact: true })).toBeVisible();
  expect(double.state.posts.at(-1)).toMatchObject({ pathname: '/api/admin/treasury/reversals', payload: { movement_id: 103, store_expected_balance: '70.00' } });
  expect(double.state.posts.at(-1)?.payload).not.toHaveProperty('management_expected_balance');

  // The original adjustment stays in the statement and the count variance reopens for a new reason.
  await branchRow.getByRole('button', 'كشف').tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog.getByTestId('management-movement-VA-00000001')).toContainText(/معكوسة\s*\(\s*TR-00000002\s*\)/);
  await expect(dialog.getByTestId('management-movement-TR-00000002')).toContainText('عكس حركة');
  await expect(dialog.getByTestId('management-movement-TR-00000002')).toContainText('عكس VA-00000001: Missing cash found in the safe');
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await expect(branchRow).toContainText('$100');
  await expect(branchRow.getByRole('button', 'تسوية الفرق')).toBeVisible();
});

test('treasury corrections stay localized, left-to-right and within a 390px dark English viewport', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const double = createTreasuryDouble();
  await browser.route(/\/api\/admin\/(treasury|dashboard)(\/|\?|$)/, double.handle);
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.setViewport({ width: 390, height: 844 });
  const main = await openTreasury(app, screen, true);
  const noOverflow = () => browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

  const branchRow = main.getByRole('row').filter({ hasText: double.branch.name });
  await branchRow.getByRole('button', 'Withdraw cash').tap();
  let dialog = screen.getByRole('dialog');
  expect(await dialog.getAttribute('dir')).toBe('ltr');
  await dialog.getByText('+ Record cash count or variance', { exact: true }).tap();
  await dialog.getByLabel('Actual Cash Counted in Drawer').fill('90');
  await expect(dialog.getByText('Shortage of $10 vs calculated ($100). Only the cash actually received enters Management Treasury.', { exact: true })).toBeVisible();
  await dialog.getByRole('checkbox', /Close difference on store/).tap();
  await dialog.getByLabel('Reason for difference (Required)').fill('Change given twice');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).direction)).toBe('ltr');
  await expect.poll(noOverflow).toBe(true);
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-withdrawal-variance-closure-english-dark-390');
  await dialog.getByRole('button', 'Withdraw $90 from Damascus branch').tap();
  await expect(main.getByText('Variance adjustment and withdrawal recorded. Both treasury balances are updated.', { exact: true })).toBeVisible();
  await expect(branchRow).toContainText(/Adjusted · \s*VA-00000001/);

  await main.getByRole('tab', 'Management treasury ledger').tap();
  await main.getByTestId('ledger-row-TW-00000001').getByRole('button', 'Reverse').tap();
  dialog = screen.getByRole('dialog');
  expect(await dialog.getAttribute('dir')).toBe('ltr');
  await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('+$90 ($0 → $90)');
  await expect.poll(noOverflow).toBe(true);
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-reverse-withdrawal-english-dark-390');
  await dialog.getByRole('button', 'Cancel').tap();

  await main.getByRole('tab', /Store treasuries/).tap();
  await branchRow.getByRole('button', 'Statement').tap();
  dialog = screen.getByRole('dialog');
  expect(await dialog.getAttribute('dir')).not.toBe('rtl');
  await expect(dialog).toContainText('Treasury & Audit: Damascus branch');
  await expect(dialog.getByTestId('management-movement-VA-00000001')).toContainText('Treasury Variance Adjustment');
  await expect(dialog.getByTestId('management-movement-VA-00000001')).toContainText('−$10');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).direction)).toBe('ltr');
  await expect.poll(noOverflow).toBe(true);
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-store-statement-english-dark-390');
  expect(await browser.evaluate(() => document.body.dataset.adminTheme)).toBe('dark');
  expect(await browser.evaluate(() => /[٠-٩]/.test(document.body.innerText))).toBe(false);
});

test('treasury variance closure stays right-to-left and within a 390px light Arabic viewport', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const double = createTreasuryDouble();
  await browser.route(/\/api\/admin\/(treasury|dashboard)(\/|\?|$)/, double.handle);
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.restart();
  const main = screen.getByRole('main');
  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('navigation').getByRole('link', 'إدارة الخزائن').tap();
  await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible();

  const branchRow = main.getByRole('row').filter({ hasText: double.branch.name });
  await branchRow.getByRole('button', 'سحب نقد').tap();
  const dialog = screen.getByRole('dialog');
  expect(await dialog.getAttribute('dir')).toBe('rtl');
  await dialog.getByText('+ تسجيل عدّ فعلي أو فرق جرد', { exact: true }).tap();
  await dialog.getByLabel('المبلغ المعدود فعلياً في الصندوق').fill('120');
  await dialog.getByRole('checkbox', /إغلاق الفرق بتسوية رصيد المتجر/).tap();
  await dialog.getByLabel('سبب الفرق (إلزامي)').fill('Unrecorded cash sale');
  await expect(dialog.getByTestId('withdraw-preview-mgmt')).toHaveText('$170');
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('116-withdrawal-variance-closure-arabic-light-390');
  expect(await browser.evaluate(() => document.body.dataset.adminTheme)).toBe('light');
  expect(await browser.evaluate(() => /[٠-٩]/.test(document.body.innerText))).toBe(false);
});

// Owner decision 4 (2026-12-06): the store row reverses the latest count's active adjustment,
// whichever day it was posted, through the same reverse dialog.
test('admin adjusts a count variance from the store row and reverses that adjustment from the same row', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const double = createTreasuryDouble((state) => {
    state.counts.push({
      id: 1, store: { id: 41, name: 'Damascus branch' }, actual_amount: '70.00', calculated_amount: '100.00',
      variance_amount: '-30.00', counted_at: POSTED_AT, counted_by: 'Admin User',
    });
  });
  await browser.route(/\/api\/admin\/(treasury|dashboard)(\/|\?|$)/, double.handle);
  await browser.setViewport({ width: 1280, height: 900 });
  const main = await openTreasury(app, screen);

  const branchRow = main.getByRole('row').filter({ hasText: double.branch.name });
  await expect(branchRow).toContainText('فرق −$30');
  await expect(branchRow.getByRole('button', 'عكس التسوية')).toHaveCount(0);
  await branchRow.getByRole('button', 'تسوية الفرق').tap();
  let dialog = screen.getByRole('dialog');
  await dialog.getByLabel('سبب الفرق (إلزامي)').fill('Shortage approved after review');
  await dialog.getByRole('button', 'تثبيت تسوية −$30').tap();
  await expect(main.getByText('تم تسجيل تسوية فرق الجرد وإشعار مدير المتجر.', { exact: true })).toBeVisible();
  await expect(branchRow).toContainText(/مسوّى · \s*VA-00000001/);
  await expect(branchRow.getByRole('button', 'تسوية الفرق')).toHaveCount(0);

  await branchRow.getByRole('button', 'عكس التسوية').tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog).toContainText('عكس حركة (VA-00000001)');
  await expect(dialog).toContainText('تسوية فرق جرد');
  await expect(dialog).toContainText('Damascus branch');
  await expect(dialog).toContainText('Shortage approved after review');
  await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('+$30 ($70 → $100)');
  await expect(dialog.getByTestId('reversal-management-effect')).toHaveCount(0);
  await expect(dialog.getByRole('button', 'تثبيت القيد العكسي لـ VA-00000001')).toBeDisabled();
  await dialog.getByLabel('سبب القيد العكسي (إلزامي)').fill('Missing cash found in the safe');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('132-row-reverse-adjustment-dialog-arabic-light-1280');
  await dialog.getByRole('button', 'تثبيت القيد العكسي لـ VA-00000001').tap();

  await expect(main.getByText('تم تسجيل القيد العكسي للحركة VA-00000001 مع حفظ الحركة الأصلية في السجل.', { exact: true })).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  const reversal = double.state.posts.at(-1);
  expect(reversal).toMatchObject({ pathname: '/api/admin/treasury/reversals', payload: {
    movement_id: 101, store_expected_balance: '70.00', reason: 'Missing cash found in the safe',
  } });
  expect(reversal?.payload).not.toHaveProperty('management_expected_balance');
  await expect(branchRow).toContainText('$100');
  await expect(branchRow.getByRole('button', 'عكس التسوية')).toHaveCount(0);
  await expect(branchRow.getByRole('button', 'تسوية الفرق')).toBeVisible();
});

test('the store row reverses an adjustment posted on an earlier day, in English', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  // Fixture: the count and its adjustment were posted three days before the business day.
  const EARLIER = '2026-11-30T09:15:00+03:00';
  const double = createTreasuryDouble((state) => {
    state.counts.push({
      id: 1, store: { id: 41, name: 'Damascus branch' }, actual_amount: '70.00', calculated_amount: '100.00',
      variance_amount: '-30.00', counted_at: EARLIER, counted_by: 'Admin User',
    });
    state.adjustments.push({
      id: 1, reference: 'VA-00000007', count_id: 1, store: { id: 41, name: 'Damascus branch' }, variance: -30,
      reason: 'Shortage approved last week', movement_id: 77, reversed_by: null, posted_at: EARLIER,
    });
    state.balances.set(41, 70);
  });
  await browser.route(/\/api\/admin\/(treasury|dashboard)(\/|\?|$)/, double.handle);
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.setViewport({ width: 1280, height: 900 });
  await app.restart();
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('link', 'Treasury Management').tap();
  await expect(main.getByRole('heading', 'Treasury Management', { level: 1 })).toBeVisible();

  const branchRow = main.getByRole('row').filter({ hasText: double.branch.name });
  await expect(branchRow).toContainText(/Adjusted · \s*VA-00000007/);
  await expect(branchRow.getByRole('button', 'Adjust variance')).toHaveCount(0);
  await branchRow.getByRole('button', 'Reverse adjustment').tap();
  const dialog = screen.getByRole('dialog');
  expect(await dialog.getAttribute('dir')).toBe('ltr');
  await expect(dialog).toContainText('Reverse Movement (VA-00000007)');
  await expect(dialog).toContainText('30/11/2026');
  await expect(dialog).toContainText('Shortage approved last week');
  await expect(dialog.getByTestId('reversal-store-effect')).toHaveText('+$30 ($70 → $100)');
  await expect(dialog.getByTestId('reversal-management-effect')).toHaveCount(0);
  await dialog.getByLabel('Reversal Reason (Required)').fill('Cash found during the weekly audit');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('132-row-reverse-earlier-adjustment-english-light-1280');
  await dialog.getByRole('button', 'Post Reversal for VA-00000007').tap();

  await expect(main.getByText('Posted append-only reversal for VA-00000007.', { exact: true })).toBeVisible();
  const reversal = double.state.posts.at(-1);
  expect(reversal).toMatchObject({ pathname: '/api/admin/treasury/reversals', payload: { movement_id: 77, store_expected_balance: '70.00' } });
  expect(reversal?.payload).not.toHaveProperty('management_expected_balance');
  await expect(branchRow.getByRole('button', 'Reverse adjustment')).toHaveCount(0);
  await expect(branchRow.getByRole('button', 'Adjust variance')).toBeVisible();
});
