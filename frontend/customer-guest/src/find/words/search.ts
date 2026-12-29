// Searching the shop with words.
import { countWords } from '@shared/countWords.mjs';

export const SEARCH = {
  ar: {
    title: 'البحث في المتجر',
    placeholder: 'ابحث باسم المنتج أو التصنيف',
    label: 'ابحث عن منتج',
    submit: 'ابحث',
    /** \u2068 and \u2069 keep the customer's words apart from the sentence around them, in any script. */
    results: (n: number, query: string) => `${countWords('result', n)} للبحث عن «\u2068${query}\u2069»`,
    resultsTitle: 'نتائج البحث',
    clear: 'امسح',
    retry: 'إعادة المحاولة',
    hint: 'اكتب اسم منتج أو تصنيف ثم اضغط بحث',
    searching: 'جارٍ البحث',
    errorTitle: 'تعذّر البحث الآن',
    errorText: 'حدث خطأ في الاتصال بالمتجر، أعد المحاولة بعد قليل',
    emptyTitle: 'لم نجد شيئاً',
    emptyText: (query: string) => `لا يوجد عندنا منتج باسم «\u2068${query}\u2069». جرّب كلمة أخرى.`,
    browse: 'تصفّح المتجر',
  },
  en: {
    title: 'Search the store',
    placeholder: 'Search by product or category name',
    label: 'Search for a product',
    submit: 'Search',
    results: (n: number, query: string) => `${countWords('result', n, 'en')} for “\u2068${query}\u2069”`,
    resultsTitle: 'Search results',
    clear: 'Clear',
    retry: 'Try again',
    hint: 'Type a product or category name, then select Search',
    searching: 'Searching',
    errorTitle: 'Search is unavailable right now',
    errorText: 'We could not reach the store. Try again in a moment.',
    emptyTitle: 'Nothing found',
    emptyText: (query: string) => `We have no product called “\u2068${query}\u2069”. Try another word.`,
    browse: 'Browse the shop',
  },
};
