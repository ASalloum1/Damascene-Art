import assert from 'node:assert/strict';
import { test } from 'node:test';
import { staffHome } from '../shared/staffNavigation.mjs';

test('staff home uses only configured same-host sibling ports', () => {
  const location = new URL('http://127.0.0.1:18173/staff/login?next=%2Fstore%2F%3Fpage%3Dorders');
  assert.equal(staffHome('store-manager', location, { store: '18175', admin: '18174' }), 'http://127.0.0.1:18175/store/?page=orders');
  assert.equal(staffHome('admin', location, { store: '18175', admin: '18174' }), 'http://127.0.0.1:18174/admin/');
  assert.equal(staffHome('admin', new URL('http://example.test/staff/login?next=%2F%2Fevil.test'), {}), '/admin/');
  assert.equal(staffHome('store-manager', new URL('http://example.test/staff/login?next=%2Fstore%2F..%2Fadmin%2F'), {}), '/store/');
  assert.throws(() => staffHome('admin', location, { admin: 'invalid' }));
});
