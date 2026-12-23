// Customer copy for the visual-search screens, Arabic first with English.
// Each language is one module-level object, so memoized children receive a
// stable reference. Numbers stay in Western digits (0-9) in both languages.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const SUPPORTED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const ar = {
  lang: 'ar',
  dir: 'rtl',
  title: 'البحث بالصورة',
  back: 'العودة',
  uploadRegion: 'منطقة الصورة المرفوعة',
  dropZoneLabel: 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك',
  dropHelper: 'اسحب صورة هنا أو انقر للاختيار',
  dropFormats: 'JPEG, PNG, WebP: حتى 10 ميجابايت',
  dropHint: 'يبحث النظام عن منتجات شبيهة في كتالوجنا',
  chooseFromDevice: 'اختيار من الجهاز',
  or: 'أو',
  takePhoto: 'التقاط صورة بالكاميرا',
  previewRegion: 'الصورة المرفوعة للبحث',
  previewAlt: 'الصورة المرفوعة للبحث',
  removeImage: 'إزالة الصورة والبدء من جديد',
  searchAnother: 'بحث بصورة أخرى',
  resultsRegion: 'نتائج البحث البصري',
  searching: 'جاري البحث عن منتجات مشابهة…',
  noMatchTitle: 'لم نجد منتجات مطابقة',
  noMatchHint: 'جرّب صورة بزاوية أو إضاءة مختلفة',
  textSearch: 'ابحث عن منتجاتنا بالاسم',
  unavailableTitle: 'خدمة البحث البصري غير متاحة حالياً',
  unavailableHint: 'حاول مجدداً بعد قليل، أو ابحث عن منتجاتنا بالاسم.',
  retry: 'إعادة المحاولة',
  chooseAnother: 'اختيار صورة أخرى',
  errors: {
    unsupported_file: 'نوع الملف غير مدعوم. اختر صورة بصيغة JPEG أو PNG أو WebP.',
    file_too_large: 'حجم الصورة أكبر من 10 ميجابايت. اختر صورة أصغر.',
    rate_limited: 'أجريت عمليات بحث كثيرة خلال دقيقة. انتظر قليلاً ثم حاول مجدداً.',
    generic: 'حدث خطأ غير متوقع. حاول مجدداً.',
  },
  cancelled: 'تم إلغاء البحث',
  viewProduct: (name) => `عرض المنتج: ${name}`,
  matchLabel: (percent) => `نسبة التطابق ${percent} بالمئة`,
  matchBadge: (percent) => `${percent}% تطابق`,
  outOfStock: 'غير متوفر',
  pagination: 'تصفح صفحات النتائج',
  previousPage: 'الصفحة السابقة',
  nextPage: 'الصفحة التالية',
  pageLabel: (page) => `الصفحة ${page}`,
};

const en = {
  lang: 'en',
  dir: 'ltr',
  title: 'Search by photo',
  back: 'Back',
  uploadRegion: 'Photo upload area',
  dropZoneLabel: 'Photo upload area. Click to choose a photo or drag one from your device',
  dropHelper: 'Drag a photo here or click to choose',
  dropFormats: 'JPEG, PNG, WebP: up to 10 MB',
  dropHint: 'We look for similar products in our catalog',
  chooseFromDevice: 'Choose from device',
  or: 'or',
  takePhoto: 'Take a photo',
  previewRegion: 'Photo used for the search',
  previewAlt: 'Photo used for the search',
  removeImage: 'Remove the photo and start over',
  searchAnother: 'Search with another photo',
  resultsRegion: 'Visual search results',
  searching: 'Looking for similar products…',
  noMatchTitle: 'No matching products found',
  noMatchHint: 'Try a photo from another angle or in different light',
  textSearch: 'Search our products by name',
  unavailableTitle: 'Visual search is unavailable right now',
  unavailableHint: 'Try again shortly, or search our products by name.',
  retry: 'Try again',
  chooseAnother: 'Choose another photo',
  errors: {
    unsupported_file: 'This file type is not supported. Choose a JPEG, PNG, or WebP photo.',
    file_too_large: 'The photo is larger than 10 MB. Choose a smaller one.',
    rate_limited: 'Too many searches in a minute. Wait a moment, then try again.',
    generic: 'Something went wrong. Please try again.',
  },
  cancelled: 'Search cancelled',
  viewProduct: (name) => `View product: ${name}`,
  matchLabel: (percent) => `${percent} percent match`,
  matchBadge: (percent) => `${percent}% match`,
  outOfStock: 'Out of stock',
  pagination: 'Result pages',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageLabel: (page) => `Page ${page}`,
};

export function getVisualSearchCopy(language) {
  return language === 'en' ? en : ar;
}

export const DEFAULT_VISUAL_SEARCH_COPY = ar;
