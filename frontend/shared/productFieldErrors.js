// Laravel names invalid fields. Keep server text out of the bilingual form.
export function productFieldErrors(error, english) {
  const invalid = error?.body?.errors ?? error?.payload?.errors;
  if (error?.status !== 422 || !invalid) return {};
  const limit = error.body?.global_order_limit ?? error.payload?.global_order_limit;
  const maximum = Number.isInteger(limit) ? ` (${limit})` : '';
  const messages = {
    name: english ? 'Enter a product name up to 255 characters.' : 'أدخل اسم المنتج بما لا يتجاوز 255 حرفاً.',
    name_en: english ? 'Write the English name in Latin letters, up to 70 characters.' : 'اكتب الاسم الإنجليزي بحروف لاتينية، بما لا يتجاوز 70 حرفاً.',
    details: english ? 'Check the product specifications.' : 'راجع مواصفات المنتج.',
    details_en: english ? 'Check the English description.' : 'راجع الوصف بالإنجليزية.',
    price: english ? 'Check the product price.' : 'راجع سعر المنتج.',
    max_quantity_per_order: english ? `Enter a whole number from 1 to the global limit${maximum}.` : `أدخل عدداً صحيحاً من 1 حتى الحد العام${maximum}.`,
    quantity: english ? 'Enter a positive whole quantity.' : 'أدخل كمية صحيحة موجبة.',
    store_id: english ? 'Choose an available location.' : 'اختر موقعاً متاحاً.',
    category_id: english ? 'Choose a category for this store.' : 'اختر تصنيفاً لهذا المتجر.',
  };
  return Object.fromEntries(Object.entries(messages).filter(([field]) => Object.hasOwn(invalid, field)));
}
