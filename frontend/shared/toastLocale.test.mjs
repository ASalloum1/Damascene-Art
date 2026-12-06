import assert from 'node:assert/strict';
import test from 'node:test';
import { documentToastLocale, toastLocale } from './toastLocale.mjs';

test('an English page gets left-to-right toasts with English controls', () => {
  assert.deepEqual(toastLocale('en'), { lang: 'en', dir: 'ltr', regionLabel: 'Notifications', dismissLabel: 'Dismiss notification' });
  assert.equal(toastLocale('en-GB').dir, 'ltr');
});

test('an Arabic or unknown page gets right-to-left toasts with Arabic controls', () => {
  assert.deepEqual(toastLocale('ar'), { lang: 'ar', dir: 'rtl', regionLabel: 'الإشعارات', dismissLabel: 'إغلاق الإشعار' });
  assert.equal(toastLocale(undefined).dir, 'rtl');
  assert.equal(toastLocale('').lang, 'ar');
});

test('the document locale is read from the html lang attribute', () => {
  assert.equal(documentToastLocale({ documentElement: { lang: 'en' } }).dir, 'ltr');
  assert.equal(documentToastLocale({ documentElement: { lang: 'ar' } }).dir, 'rtl');
  assert.equal(documentToastLocale(undefined).lang, 'ar');
});
