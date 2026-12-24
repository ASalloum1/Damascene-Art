/**
 * Puts a password message from staffProfile.mjs under the field it is about (ADR 0034).
 *
 * @param {string} message — from passwordFormError or passwordChangeError
 * @param {{ current: string, newPass: string, confirm: string }} form
 * @param {object} copy — staffProfileCopy(english)
 * @returns {{ current?: string, newPass?: string, confirm?: string }} empty when the message is about no field
 */
export function passwordFieldErrors(message, form, copy) {
  if (message === copy.passwordMissing) {
    return Object.fromEntries(Object.keys(form).filter((field) => !form[field]).map((field) => [field, copy.required]));
  }
  if (message === copy.passwordShort) return { newPass: message };
  if (message === copy.passwordMismatch) return { confirm: message };
  if (message === copy.currentPasswordWrong) return { current: message };
  return {};
}
