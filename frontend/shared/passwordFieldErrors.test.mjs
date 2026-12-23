import assert from 'node:assert/strict';
import test from 'node:test';
import { passwordFieldErrors } from './passwordFieldErrors.mjs';
import { passwordChangeError, passwordFormError, staffProfileCopy } from './staffProfile.mjs';

const copy = staffProfileCopy(true);
const errorsOf = (form) => passwordFieldErrors(passwordFormError(form, copy), form, copy);

test('each password check marks the field it is about', () => {
  assert.deepEqual(errorsOf({ current: 'old', newPass: '', confirm: '' }), {
    newPass: 'This field is required', confirm: 'This field is required',
  });
  assert.deepEqual(errorsOf({ current: 'old', newPass: 'short', confirm: 'short' }), {
    newPass: 'The new password needs at least 8 characters',
  });
  assert.deepEqual(errorsOf({ current: 'old', newPass: 'long-enough', confirm: 'long-enougH' }), {
    confirm: 'The new password and its confirmation do not match',
  });
});

test('a refused current password marks its field, and a server failure marks none', () => {
  const form = { current: 'old', newPass: 'long-enough', confirm: 'long-enough' };
  const refused = passwordChangeError({ status: 422, body: { message: 'Wrong.' } }, copy);
  assert.deepEqual(passwordFieldErrors(refused, form, copy), { current: 'The current password is incorrect' });
  assert.deepEqual(passwordFieldErrors(passwordChangeError({ status: 500 }, copy), form, copy), {});
});
