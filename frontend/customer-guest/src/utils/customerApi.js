// Small helpers for the customer API (backend/routes/Customers.php).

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
