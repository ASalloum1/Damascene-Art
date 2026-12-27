import assert from 'node:assert/strict';
import test from 'node:test';
import { accountRow, disableLines, inOrder, saveEffects, waitingWork } from '../src/pages/admin/users/accountText.mjs';

// #404: the page promises only what the server does; AccountDisableImpactTest proves the same things there.
const manager = { roleKey: 'store-manager', statusKey: 'active', storeId: 4, store: 'فرع الحميدية', storeManagerId: 9 };
const stores = [{ id: 4, name: 'فرع الحميدية', manager: { store_manager_id: 9, name: 'مازن' } }, { id: 5, name: 'فرع الصالحية', manager: { store_manager_id: 10, name: 'رنا' } }, { id: 6, name: 'فرع جديد', manager: null }];
const change = (fields) => saveEffects(manager, { role: 'store-manager', status: 'active', storeId: '4', ...fields }, stores, false);

test('stopping an account counts only what is open, and names the store that stays without anybody', () => {
  const impact = { open_sessions: 2, paired_phones: 1, waiting: { incoming_transfers_awaiting_receipt: 3, branch_settlements_awaiting_receipt: 0 } };
  const lines = disableLines(manager, impact, manager.store, false);
  assert.match(lines[0], /جلساته المفتوحة الآن: 2/);
  assert.match(lines[2], /الهواتف المقترنة.*: 1/);
  assert.match(lines[3], /^يبقى فرع الحميدية باسمه/);
  assert.deepEqual(waitingWork(manager, impact).map(({ ar, total }) => [ar, total]), [['تحويلات قادمة للاستلام', 3]]);
  // Before the numbers are here, or without them, nothing is claimed about them.
  assert.deepEqual(disableLines(manager, null, manager.store, false).filter((line) => /\d/.test(line)), []);
  assert.deepEqual(waitingWork(manager, null), []);
});

test('a customer keeps the open orders, and a manager without a store leaves none behind', () => {
  assert.equal(disableLines({ roleKey: 'customers', storeId: null }, null, '', false).at(-1), 'طلباته الجارية تبقى كما هي.');
  assert.equal(disableLines({ ...manager, storeId: null }, null, '', false).length, 2);
});

test('the form says what saving does, and says nothing while nothing more than the fields changes', () => {
  assert.deepEqual(change({}), { role: [], status: [], storeId: [] });
  assert.deepEqual(change({ storeId: '' }).storeId, ['يبقى فرع الحميدية بلا مدير.']);
  assert.deepEqual(change({ storeId: '5' }).storeId, ['يبقى فرع الحميدية بلا مدير.', 'يديره الآن رنا، ويصبح بلا متجر بعد الحفظ.']);
  assert.deepEqual(change({ role: 'customers', storeId: '' }), { role: ['يُسجَّل خروجه من كل جهاز عند الحفظ.', 'يبقى فرع الحميدية بلا مدير.'], status: [], storeId: [] });
  // The server refuses the online store to a manager who still runs a branch, so the branch is not said to be left.
  assert.deepEqual(change({ role: 'online-manager', storeId: '' }).role, ['يُسجَّل خروجه من كل جهاز عند الحفظ.']);
  assert.equal(change({ status: 'disabled' }).status.length, 1);
  assert.deepEqual(saveEffects(null, { role: 'store-manager', status: 'active', storeId: '6' }, stores, false), { role: [], status: [], storeId: [] });
});

test('the team stands by role and name, the customers as the head of a column asks', () => {
  const user = (id, role, first_name, fields) => accountRow({ id, role, first_name, last_name: '', full_name: first_name, ...fields });
  assert.deepEqual(inOrder([user(1, 'store-manager', 'ب'), user(2, 'store-manager', 'أ'), user(3, 'online-manager', 'ي'), user(4, 'admin', 'ي')], null, 'ar').map(({ id }) => id), [4, 3, 2, 1]);
  const customers = [user(1, 'customers', 'أ', { last_active_at: '2026-12-02T10:00:00Z', no_defect_refusals: 2 }), user(2, 'customers', 'ب'), user(3, 'customers', 'ج', { last_active_at: '2026-12-03T10:00:00Z' })];
  assert.deepEqual(inOrder(customers, { key: 'lastActive', direction: 'desc' }, 'ar').map(({ id }) => id), [3, 1, 2]);
  assert.deepEqual(inOrder(customers, { key: 'noDefectRefusals', direction: 'desc' }, 'ar').map(({ id }) => id), [1, 3, 2]);
});
