import assert from 'node:assert/strict';
import test from 'node:test';
import { storeDisplayName } from './storeDisplayName.mjs';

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
