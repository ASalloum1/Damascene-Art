import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAuthPreferences, writeAuthPreference } from './authPreferences.mjs';

test('auth preferences persist only valid values under separate versioned portal keys', () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
    },
  });

  try {
    assert.deepEqual(readAuthPreferences('customer'), { language: 'ar', theme: 'system' });
    writeAuthPreference('customer', 'language', 'en');
    writeAuthPreference('customer', 'theme', 'light');
    writeAuthPreference('staff', 'language', 'ar');
    writeAuthPreference('staff', 'theme', 'dark');

    assert.deepEqual(readAuthPreferences('customer'), { language: 'en', theme: 'light' });
    assert.deepEqual(readAuthPreferences('staff'), { language: 'ar', theme: 'dark' });
    assert.deepEqual([...values.keys()].sort(), [
      'damascene.auth.customer.language.v1',
      'damascene.auth.customer.theme.v1',
      'damascene.auth.staff.language.v1',
      'damascene.auth.staff.theme.v1',
    ]);

    writeAuthPreference('customer', 'language', 'fr');
    writeAuthPreference('staff', 'theme', 'sepia');
    assert.deepEqual(readAuthPreferences('customer'), { language: 'en', theme: 'light' });
    assert.deepEqual(readAuthPreferences('staff'), { language: 'ar', theme: 'dark' });
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  }
});

test('auth preferences fall back safely when browser storage is unavailable', () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('storage unavailable'); },
  });

  try {
    assert.deepEqual(readAuthPreferences('staff'), { language: 'ar', theme: 'system' });
    assert.equal(writeAuthPreference('staff', 'language', 'en'), 'en');
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  }
});
