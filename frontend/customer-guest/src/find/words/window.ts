// The words of the search window. What it shares with the two search pages comes from search.ts and photo.ts.
export const FIND = {
  ar: {
    title: 'البحث',
    placeholder: 'ابحث باسم المنتج…',
    byPhoto: 'ابحث بصورة',
    otherPhoto: 'غيّر الصورة',
    byWords: 'ابحث بالاسم',
    products: 'منتجات',
    allProducts: 'اعرض كل المنتجات',
    allResults: 'اعرض كل النتائج',
    none: (query: string) => `لا يوجد عندنا منتج باسم «\u2068${query}\u2069». جرّب كلمة أخرى، أو ابحث بصورة.`,
  },
  en: {
    title: 'Search',
    placeholder: 'Search by product name…',
    byPhoto: 'Search with a photo',
    otherPhoto: 'Change the photo',
    byWords: 'Search by name',
    products: 'Products',
    allProducts: 'Show all products',
    allResults: 'Show all results',
    none: (query: string) => `We have no product called “\u2068${query}\u2069”. Try another word, or search with a photo.`,
  },
};
