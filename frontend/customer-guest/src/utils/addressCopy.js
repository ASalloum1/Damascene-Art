// Copy for saving an address (#243), shared by the address book and the checkout form.
// The forms check required fields first, so a field the server refuses is too long.
export const ADDRESS_SAVE_COPY = {
  lang: 'ar',
  byField: {
    country: 'اسم البلد طويل جداً، اختصره ثم أعد المحاولة.',
    city: 'اسم المدينة طويل جداً، اختصره ثم أعد المحاولة.',
    street: 'اسم الشارع طويل جداً، اختصره ثم أعد المحاولة.',
    zip_code: 'الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.',
  },
  fallback: 'تعذّر إضافة العنوان.',
};
