// PROTOTYPE ONLY (#252): the extra customer copy of visual-search variants B and C. The
// shared strings stay in components/visualSearch/visualSearchCopy.js. Digits 0-9, no em dashes.

/** Arabic count agreement: 1, 2, 3-10, 11+. */
function arCount(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

const ar = {
  heroTitle: 'ابحث بصورة عن منتج يشبهها',
  heroLead: 'صوّر منتجاً أعجبك أو ارفع صورته، ونعرض لك أقرب المنتجات إليه من كتالوجنا.',
  tipsLabel: 'لنتائج أدق',
  tips: ['منتج واحد في الصورة', 'إضاءة واضحة', 'خلفية بسيطة'],
  dropHere: 'أفلت الصورة هنا',
  queryLabel: 'بحثت بهذه الصورة',
  searchingShort: 'نبحث في الكتالوج…',
  slow: 'يستغرق البحث وقتاً أطول من المعتاد. ما زلنا نبحث، ويمكنك الإلغاء متى شئت.',
  cancel: 'إلغاء البحث',
  count: (n) => arCount(n, 'منتج واحد مشابه', 'منتجان مشابهان', 'منتجات مشابهة', 'منتجاً مشابهاً'),
  yourPhoto: 'صورتك',
  bestMatch: 'الأقرب إلى صورتك',
  otherMatches: 'منتجات قريبة أخرى',
  openProduct: 'عرض المنتج',
  match: 'التطابق',
  howTitle: 'كيف يعمل البحث بالصورة',
  how: [
    ['ارفع صورة أو التقطها', 'صورة لمنتج واحد بإضاءة واضحة.'],
    ['نقارنها بكتالوجنا', 'نبحث عن منتجات تشبهها في الشكل والنقش.'],
    ['اختر الأقرب', 'تظهر المنتجات مرتبة من الأقرب إلى صورتك.'],
  ],
  limitTitle: 'وصلت إلى حد البحث لهذه الدقيقة',
  errorTitle: 'تعذّر إكمال البحث',
  price: (value) => `${value} $`,
  enlargePhoto: (name) => `تكبير صورة ${name}`,
  close: 'إغلاق',
};

const en = {
  heroTitle: 'Find a product from a photo',
  heroLead: 'Take a photo of a product you like or upload one, and we show the closest products in our catalog.',
  tipsLabel: 'For better matches',
  tips: ['One product in the photo', 'Clear light', 'A plain background'],
  dropHere: 'Drop the photo here',
  queryLabel: 'You searched with this photo',
  searchingShort: 'Searching the catalog…',
  slow: 'This search is taking longer than usual. We are still looking, and you can cancel at any time.',
  cancel: 'Cancel search',
  count: (n) => (n === 1 ? '1 similar product' : `${n} similar products`),
  yourPhoto: 'Your photo',
  bestMatch: 'Closest to your photo',
  otherMatches: 'Other close products',
  openProduct: 'View product',
  match: 'Match',
  howTitle: 'How photo search works',
  how: [
    ['Upload or take a photo', 'One product, in clear light.'],
    ['We compare it with our catalog', 'We look for products with a similar shape and pattern.'],
    ['Pick the closest', 'Products are ordered from the closest to your photo.'],
  ],
  limitTitle: 'You reached the search limit for this minute',
  errorTitle: 'The search could not finish',
  price: (value) => `$${value}`,
  enlargePhoto: (name) => `Enlarge the photo of ${name}`,
  close: 'Close',
};

export function getVisualSearch252Copy(english) {
  return english ? en : ar;
}
