// PROTOTYPE ONLY (#251). Copy for the «آراء زبائننا» variants B and C.
// The lead line restates ADR 0031: ratings come from customers who received an
// order, and the section shows the newest ones whatever their stars.
export const REVIEWS_COPY = {
  title: { ar: 'آراء زبائننا', en: 'What our customers say' },
  lead: {
    ar: 'أحدث آراء زبائن استلموا طلباتهم، كما كتبوها، بلا انتقاء حسب النجوم.',
    en: 'The newest reviews from customers who received their orders, as they wrote them, whatever their stars.',
  },
  customer: { ar: 'زبون', en: 'Customer' },
  previous: { ar: 'الرأي السابق', en: 'Previous review' },
  next: { ar: 'الرأي التالي', en: 'Next review' },
  of: { ar: 'من', en: 'of' },
  loading: { ar: 'جارٍ تحميل آراء الزبائن', en: 'Loading customer reviews' },
  showReview: { ar: 'عرض رأي', en: 'Show review by' },
};

export const t = (entry, english) => (english ? entry.en : entry.ar);
