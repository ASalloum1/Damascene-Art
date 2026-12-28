import assert from 'node:assert/strict';
import test from 'node:test';
import { profileSaveErrors, staffProfileCopy } from './staffProfile.mjs';
import { deviceName, readDevice } from './staffProfile/deviceName.mjs';

const SAFARI = 'Version/18.1 Mobile/15E148 Safari/604.1';
const WEBKIT = 'AppleWebKit/537.36 (KHTML, like Gecko)';

test('a device is named by its browser and its system, not by what the browser also calls itself', () => {
  const names = {
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/143.0.0.0 Safari/537.36`]: 'Chrome on Windows',
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`]: 'Edge on Windows',
    [`Mozilla/5.0 (Linux; Android 10; K) ${WEBKIT} Chrome/143.0.0.0 Mobile Safari/537.36`]: 'Chrome on Android',
    [`Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A155F) ${WEBKIT} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`]: 'Samsung Internet on Android',
    [`Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${SAFARI}`]: 'Safari on iPhone',
    'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0': 'Firefox on Linux',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15': 'Safari on Mac',
  };
  for (const [text, name] of Object.entries(names)) assert.equal(deviceName(text, true), name);
  assert.equal(deviceName('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', false), 'Firefox على Linux');
});

test('a phone is told from a computer, and a session without a name says so', () => {
  assert.equal(readDevice(`Mozilla/5.0 (Linux; Android 10; K) ${WEBKIT} Chrome/143.0.0.0 Mobile Safari/537.36`).handheld, true);
  assert.equal(readDevice(`Mozilla/5.0 (X11; Linux x86_64) ${WEBKIT} Chrome/143.0.0.0 Safari/537.36`).handheld, false);
  assert.equal(deviceName(null, false), 'جهاز غير معروف');
  assert.equal(deviceName('curl/8.5.0', true), 'Unknown device');
});

test('both languages have the same words', () => {
  assert.deepEqual(Object.keys(staffProfileCopy(true)), Object.keys(staffProfileCopy(false)));
});

test('a refused email stands under its field in the page’s words', () => {
  const copy = staffProfileCopy(false);
  const refused = { status: 422, body: { errors: { email: ['The email has already been taken.'] } } };
  assert.deepEqual(profileSaveErrors(refused, copy).fields, { email: copy.emailTaken });
});
