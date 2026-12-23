// Small helpers for the customer API (backend/routes/Customers.php).

import { apiErrorMessage, createApiError } from '../../../shared/apiErrorMessages.mjs';

/** Parses a JSON body, or returns {} when the body is empty or not JSON. */
export async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// Laravel's English validation messages, matched by phrase, in Arabic.
const VALIDATION_MESSAGES = [
  [/has already been taken/i, 'هذه القيمة مستخدمة في حساب آخر'],
  [/must be a valid email/i, 'أدخل بريدًا إلكترونيًا صحيحًا'],
  [/confirmation does not match/i, 'التأكيد لا يطابق كلمة المرور الجديدة'],
  [/must be at least/i, 'القيمة أقصر من المسموح'],
  [/must not be greater than/i, 'القيمة أطول من المسموح'],
  [/is required/i, 'هذا الحقل مطلوب'],
];

function translateValidationMessage(message) {
  const match = VALIDATION_MESSAGES.find(([pattern]) => pattern.test(message));
  return match ? match[1] : 'القيمة غير صالحة';
}

/**
 * Turns a 422 body from ValidatesApiRequests ({ message, errors: { field: [msg] } })
 * into { field: 'Arabic message' }, one message per field.
 */
export function fieldErrorsFrom(data) {
  const errors = data?.errors;
  if (!errors || typeof errors !== 'object') return {};
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [
      field,
      translateValidationMessage(Array.isArray(messages) ? messages[0] ?? '' : String(messages)),
    ]),
  );
}

// ── Failed requests (#243) ─────────────────────────────────────────────────
// Keep the API's message for diagnostics. Choose customer-facing copy by the
// server's code, a 422 field or the HTTP status (frontend/shared/apiErrorMessages.mjs).
// A page passes the copy it knows better. Each text may be one string or
// { ar, en }; `lang` (default: the page language App.jsx puts on <html>)
// picks one. Pages that have no English copy yet pass `lang: 'ar'`, so the
// whole page stays in one language.

/** 'en' when the storefront is shown in English, else 'ar'. */
export function pageLanguage() {
  const lang = globalThis.document?.documentElement?.lang;
  return typeof lang === 'string' && lang.toLowerCase().startsWith('en') ? 'en' : 'ar';
}

export function localizeCopy(copy = {}) {
  const lang = copy.lang ?? pageLanguage();
  const pick = (text) => (text && typeof text === 'object' ? text[lang] ?? text.ar : text);
  const pickAll = (texts) => (texts
    ? Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, pick(text)]))
    : undefined);
  return {
    lang,
    byCode: pickAll(copy.byCode),
    byField: pickAll(copy.byField),
    byStatus: pickAll(copy.byStatus),
    fallback: pick(copy.fallback),
  };
}

/**
 * The JSON body of a customerFetch response. A failed response throws an
 * error with `status`, `body` and copy as its `message`; the server's text
 * stays on `serverMessage` for logs.
 */
export async function readCustomerResponse(response, copy = {}) {
  const body = await readJson(response);
  if (!response.ok) throw createApiError(response.status, body, localizeCopy(copy));
  return body;
}

/**
 * What to show for an error a customer request threw: the copy of a failed
 * response, the connection copy when the request never reached the server
 * (fetch rejects with a TypeError on a network error: Fetch standard, "fetch()
 * method" steps, https://fetch.spec.whatwg.org/#fetch-method), and the page's
 * fallback otherwise.
 */
export function customerErrorMessage(error, copy = {}) {
  if (error && typeof error === 'object' && 'serverMessage' in error) return error.message;
  return apiErrorMessage({ status: error instanceof TypeError ? 0 : undefined }, localizeCopy(copy));
}

/**
 * What to show for a failed request whose message stays on the page: worded again for `copy.lang`,
 * so it follows a change of language in the header. Keep the error in state, not its message.
 */
export function shownErrorMessage(error, copy = {}) {
  return apiErrorMessage(error instanceof TypeError ? { status: 0 } : error ?? undefined, localizeCopy(copy));
}

/**
 * The field a failed customer request was refused for, among `fields`, or '' (#243 round 2).
 * Pages show a refused field under that field and any other failure as a Toast. The first
 * field the 422 `errors` names wins, the same one whose copy `apiErrorMessage` picked.
 */
export function refusedField(error, fields) {
  const errors = error?.status === 422 ? error.body?.errors : null;
  if (!errors || typeof errors !== 'object') return '';
  return Object.keys(errors).find((field) => fields.includes(field)) ?? '';
}
