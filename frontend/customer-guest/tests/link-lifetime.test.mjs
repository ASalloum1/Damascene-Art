// The emails and the account pages say how long an emailed link lasts. The backend sets it in two
// places, and each text repeats the number, so a change there fails here until every text says it.
// The chatbot's texts have the same check in ai-services/damascene-chatbot/tests/test_backend_limits.py.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const PAGES = 'frontend/customer-guest/src/pages/customerAccount';
const STATED = /\d+ ساعة|(?<=لمدة )ساعة|\d+ hours?|(?<=for )one hour/g;

// As text: accountCopy.js cannot be imported outside a browser.
const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

function backendNumber(path, pattern) {
  const found = [...read(path).matchAll(pattern)];
  assert.equal(found.length, 1, `${path}: expected one ${pattern}`);
  return Number(found[0][1]);
}

/** The texts of one email, such as 'activation', in backend/lang/<language>/emails.php. */
function emailTexts(language, email) {
  const path = `backend/lang/${language}/emails.php`;
  const texts = read(path).match(new RegExp(`'${email}' => \\[([^\\]]*)\\]`))?.[1];
  assert.ok(texts, `${path} has no ${email}`);
  return texts;
}

function assertStates(texts, expected, where) {
  assert.deepEqual([...new Set(texts.match(STATED))].sort(), [...expected].sort(), where);
}

test('every text about a link that proves an address gives the time of OneTimeLink', () => {
  const hours = backendNumber('backend/app/Models/OneTimeLink.php', /const HOURS = (\d+);/g);
  const ar = `${hours} ساعة`;
  const en = `${hours} hours`;

  for (const email of ['activation', 'email_change']) {
    assertStates(emailTexts('ar', email), [ar], `the Arabic ${email} email`);
    assertStates(emailTexts('en', email), [en], `the English ${email} email`);
  }
  for (const copy of ['activation/activationCopy.js', 'emailChange/confirmEmailCopy.js', 'account/accountCopy.js']) {
    assertStates(read(`${PAGES}/${copy}`), [ar, en], copy);
  }
});

test('every text about a password link gives the time of the password broker', () => {
  const minutes = backendNumber('backend/config/auth.php', /'expire' => (\d+),/g);
  const [ar, en] = { 60: ['ساعة', 'one hour'] }[minutes]
    ?? assert.fail(`The link now lasts ${minutes} minutes: write it in the texts, then here`);

  assertStates(emailTexts('ar', 'password_reset'), [ar], 'the Arabic password email');
  assertStates(emailTexts('en', 'password_reset'), [en], 'the English password email');
  assertStates(read(`${PAGES}/password/passwordCopy.js`), [ar, en], 'passwordCopy.js');
});
