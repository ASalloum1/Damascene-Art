import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminStoreHome } from '../src/utils/session.js';

test('unified admin denial links to the same-origin store dashboard', () => {
  assert.equal(adminStoreHome(new URL('https://art.example/admin/'), '/admin/'), '/store/');
});

test('unified admin denial ignores a configured standalone store port', () => {
  assert.equal(adminStoreHome(new URL('https://art.example/admin/'), '/admin/', '5174'), '/store/');
});

test('standalone admin denial stays unavailable without a store port', () => {
  assert.equal(adminStoreHome(new URL('http://localhost:5173/'), '/', undefined), null);
});

test('standalone admin denial links to the configured store port', () => {
  assert.equal(adminStoreHome(new URL('http://localhost:5173/'), '/', '5174'), 'http://localhost:5174/store/');
});
