import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

let deviceDark = false;
let onChange;
globalThis.matchMedia = () => ({ get matches() { return deviceDark; }, addEventListener: (_, listener) => { onChange = listener; } });
globalThis.document = { documentElement: { dataset: {} } };
const { showPreferences } = await import('./pagePreferences.mjs');
const page = document.documentElement;
const mode = () => page.dataset.colorMode;

test('the reader\'s choice wins over the device', () => {
  deviceDark = true;
  const stop = showPreferences('customer', { language: 'ar', theme: 'light' });
  assert.equal(mode(), 'light');
  stop();
});

test('"system" follows the device, also when it changes', () => {
  deviceDark = false;
  const stop = showPreferences('customer', { language: 'ar', theme: 'system' });
  assert.equal(mode(), 'light');
  deviceDark = true;
  onChange();
  assert.equal(mode(), 'dark');
  stop();
});

test('the page says its language and direction', () => {
  const stop = showPreferences('staff', { language: 'en', theme: 'light' });
  assert.deepEqual([page.lang, page.dir], ['en', 'ltr']);
  stop();
  showPreferences('staff', { language: 'ar', theme: 'light' })();
  assert.deepEqual([page.lang, page.dir], ['ar', 'rtl']);
});

test('the staff sign-in page keeps the staff choice, then the storefront takes its own back', () => {
  // React runs the inner provider's effect before the outer one.
  const leaveStaff = showPreferences('staff', { language: 'en', theme: 'dark' });
  const leaveCustomer = showPreferences('customer', { language: 'ar', theme: 'light' });
  assert.deepEqual([mode(), page.lang], ['dark', 'en']);
  leaveStaff();
  assert.deepEqual([mode(), page.lang], ['light', 'ar']);
  leaveCustomer();
});

for (const [app, scope] of [['customer-guest', 'customer'], ['Admin-panel', 'staff'], ['store-manager-dashboard', 'staff']]) {
  test(`${app} paints its first frame in the reader's theme`, () => {
    const script = readFileSync(new URL(`../${app}/index.html`, import.meta.url), 'utf8').match(/<script>([\s\S]*?)<\/script>/)?.[1];
    assert.ok(script, 'index.html has no theme script');
    const firstPaint = (stored, dark) => {
      const root = { dataset: {} };
      const read = typeof stored === 'function' ? stored : (key) => (key === `damascene.auth.${scope}.theme.v1` ? stored : null);
      const address = { pathname: '/shop', search: '' };
      new Function('localStorage', 'matchMedia', 'document', 'location', script)({ getItem: read }, () => ({ matches: dark }), { documentElement: root }, address);
      // The customer site names its theme `data-theme`; the staff pages, with the shared palette, `data-color-mode`.
      return root.dataset[scope === 'customer' ? 'theme' : 'colorMode'];
    };
    assert.equal(firstPaint('light', true), 'light');
    assert.equal(firstPaint('dark', false), 'dark');
    for (const stored of ['system', null, 'unknown', () => { throw new Error('storage is blocked'); }]) {
      assert.equal(firstPaint(stored, true), 'dark');
      assert.equal(firstPaint(stored, false), 'light');
    }
  });
}
