import assert from 'node:assert/strict';
import test from 'node:test';
import { storeChoices, storeDisplayName } from './storeDisplayName.mjs';

// #243 (13b): a store has one stored name, in Arabic for the two system locations.
test('English names the two system locations by kind and keeps a branch name', () => {
  assert.equal(storeDisplayName({ name: 'المتجر الإلكتروني', kind: 'online' }, true), 'Online Store');
  assert.equal(storeDisplayName({ store_name: 'المستودع المركزي', kind: 'warehouse' }, true), 'Central Warehouse');
  assert.equal(storeDisplayName({ name: 'Al-Midan Branch', kind: 'physical' }, true), 'Al-Midan Branch');
  assert.equal(storeDisplayName({ store_name: 'فرع الميدان', kind: 'branch' }, true), 'فرع الميدان');
});

test('Arabic keeps every stored name', () => {
  assert.equal(storeDisplayName({ name: 'المتجر الإلكتروني', kind: 'online' }, false), 'المتجر الإلكتروني');
  assert.equal(storeDisplayName({ store_name: 'المستودع المركزي', kind: 'warehouse' }, false), 'المستودع المركزي');
});

test('a missing store has no name', () => {
  assert.equal(storeDisplayName(null, true), '');
  assert.equal(storeDisplayName(undefined, false), '');
});

test('a report offers the working stores, and a disabled one only while it is the chosen one', () => {
  const stores = [{ id: 1, name: 'فرع الميدان', kind: 'physical', status: 'active' }, { id: 2, name: 'فرع الساحل', kind: 'physical', status: 'disabled' }];
  assert.deepEqual(storeChoices(stores, '', false), [{ value: '1', label: '\u2068فرع الميدان\u2069' }]);
  assert.deepEqual(storeChoices(stores, '2', false)[1], { value: '2', label: '\u2068فرع الساحل\u2069 (معطّل)' });
  assert.equal(storeChoices(stores, '2', true)[1].label, '\u2068فرع الساحل\u2069 (disabled)');
});
