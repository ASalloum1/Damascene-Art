// Searching the shop with words.
import { countWords } from '@shared/countWords.mjs';

export const SEARCH = {
  ar: {
    title: 'البحث في المتجر',
    placeholder: 'ابحث باسم المنتج أو التصنيف',
    label: 'ابحث عن منتج',
    submit: 'بحث',
    /** \u2068 and \u2069 keep the customer's words apart from the sentence around them, in any script. */
    results: (n: number, query: string) => `${countWords('result', n)} للبحث عن «\u2068${query}\u2069»`,
    resultsTitle: 'نتائج البحث',
    clear: 'امسح البحث',
    retry: 'إعادة المحاولة',
    hint: 'اكتب اسم منتج أو تصنيف ثم اضغط بحث',
    searching: 'جارٍ البحث',
    errorTitle: 'تعذّر البحث الآن',
    errorText: 'حدث خطأ في الاتصال بالمتجر، أعد المحاولة بعد قليل',
    emptyTitle: 'لا توجد نتائج',
    emptyText: (query: string) => `لا توجد منتجات تطابق «\u2068${query}\u2069»، جرّب كلمة أخرى أو تصفّح المتجر`,
    browse: 'تصفّح المتجر',
  },
  en: {
    title: 'Search the store',
    placeholder: 'Search by product or category name',
    label: 'Search for a product',
    submit: 'Search',
    results: (n: number, query: string) => `${countWords('result', n, 'en')} for “\u2068${query}\u2069”`,
    resultsTitle: 'Search results',
    clear: 'Clear the search',
    retry: 'Try again',
    hint: 'Type a product or category name, then select Search',
    searching: 'Searching',
    errorTitle: 'Search is unavailable right now',
    errorText: 'We could not reach the store. Try again in a moment.',
    emptyTitle: 'No results',
    emptyText: (query: string) => `No products match “\u2068${query}\u2069”. Try another word or browse the shop.`,
    browse: 'Browse the shop',
  },
};
