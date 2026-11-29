import assert from 'node:assert/strict';
import test from 'node:test';
import { clearLegacyBrowserCredentials } from '../shared/legacyBrowserCredentials.mjs';

test('clears only the legacy credential keys and preserves session notifications', () => {
  const values = new Map([
    ['token', 'old-browser-token'],
    ['user', '{"type":"admin"}'],
    ['damascene-staff-session-event', 'event-1'],
    ['sidebarCollapsed', 'true'],
  ]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { removeItem: (key) => values.delete(key) } },
  });

  try {
    clearLegacyBrowserCredentials();
    assert.equal(values.has('token'), false);
    assert.equal(values.has('user'), false);
    assert.equal(values.get('damascene-staff-session-event'), 'event-1');
    assert.equal(values.get('sidebarCollapsed'), 'true');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  }
});

test('does not fail when the browser denies access to local storage', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    get() { throw new Error('Storage access denied'); },
  });

  try {
    assert.doesNotThrow(clearLegacyBrowserCredentials);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  }
});
