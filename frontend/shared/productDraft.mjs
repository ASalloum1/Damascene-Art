/** Whether a form holds something other than what it opened with. */
export function draftChanged(draft, opened) {
  return Object.keys(opened).some((field) => draft[field] !== opened[field]);
}

const PROBLEMS = {
  name: (value) => !value.trim() && ['أدخل اسم المنتج.', 'Enter the product name.'],
  details: (value) => !value.trim() && ['أدخل مواصفات المنتج.', 'Enter the product specifications.'],
  price: (value) => !/^(\d+|\d*\.\d{1,2})$/.test(value.trim())
    && ['أدخل السعر رقماً من 0 فما فوق، بمنزلتين عشريتين على الأكثر.', 'Enter a price of 0 or more, with up to two decimal places.'],
  quantity: (value) => (!/^\d+$/.test(value.trim()) || Number(value) < 1)
    && ['أدخل كمية صحيحة لا تقل عن 1.', 'Enter a whole quantity of at least 1.'],
  store_id: (value) => !value && ['اختر الموقع.', 'Choose a location.'],
};

/**
 * What the form can tell before sending: one message for each of `fields` that is empty or wrong.
 * The server's own refusals come from `productFieldErrors`.
 */
export function productDraftErrors(draft, { english, fields }) {
  return Object.fromEntries(fields.flatMap((field) => {
    const problem = PROBLEMS[field](String(draft[field] ?? ''));
    return problem ? [[field, problem[english ? 1 : 0]]] : [];
  }));
}
