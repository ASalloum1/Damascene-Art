// Language and direction for the staff apps' toasts (#131 owner review). A toast is portalled
// outside every window (to <body>, or over the topmost modal dialog: toastTopLayer.mjs), so it takes
// the language the app shell set on <html> when it was raised: English toasts read left to right
// with English controls, Arabic ones right to left.
const COPY = {
  en: { dir: 'ltr', regionLabel: 'Notifications', dismissLabel: 'Dismiss notification' },
  ar: { dir: 'rtl', regionLabel: 'الإشعارات', dismissLabel: 'إغلاق الإشعار' },
};

/** @param language a document language such as `en`, `en-GB` or `ar`; anything else is Arabic (the app default). */
export function toastLocale(language) {
  const lang = String(language ?? '').toLowerCase().startsWith('en') ? 'en' : 'ar';
  return { lang, ...COPY[lang] };
}

/** The locale of the page right now, read from <html lang>. */
export function documentToastLocale(doc = globalThis.document) {
  return toastLocale(doc?.documentElement?.lang);
}
