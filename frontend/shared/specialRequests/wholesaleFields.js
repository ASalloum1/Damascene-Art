// A wholesale request's («طلب جملة») organization types and extras with their labels,
// ported from the approved prototype (#244, 59788eac). The storefront form offers them
// and the board shows them; the server accepts the same values
// (SpecialOrder::ORGANIZATION_TYPES and CUSTOMIZATIONS).

export const ORGANIZATION_TYPES = [
  { value: 'hotel', ar: 'فندق', en: 'Hotel' },
  { value: 'restaurant', ar: 'مطعم أو مقهى', en: 'Restaurant or café' },
  { value: 'company', ar: 'شركة (هدايا للموظفين أو العملاء)', en: 'Company (staff or client gifts)' },
  { value: 'retailer', ar: 'متجر يعيد البيع', en: 'Retailer' },
  { value: 'public', ar: 'جهة حكومية أو منظمة', en: 'Public body or organization' },
  { value: 'other', ar: 'أخرى', en: 'Other' },
];

export const CUSTOMIZATIONS = [
  { value: 'logo', ar: 'شعار الجهة على المنتجات', en: 'Organization logo on the products' },
  { value: 'gift_wrap', ar: 'تغليف هدايا', en: 'Gift wrapping' },
  { value: 'card', ar: 'بطاقة إهداء مطبوعة', en: 'Printed gift card' },
];

// «أخرى» comes with the customer's note (owner, 58). The board labels it; the form's own
// «أخرى» and its note box come with the round-3 port, so it is not offered from this list yet.
const OTHER_CUSTOMIZATION = { value: 'other', ar: 'أخرى', en: 'Other' };

const byValue = (list) => new Map(list.map((item) => [item.value, item]));
const ORGANIZATION_BY_VALUE = byValue(ORGANIZATION_TYPES);
const CUSTOMIZATION_BY_VALUE = byValue([...CUSTOMIZATIONS, OTHER_CUSTOMIZATION]);

export const organizationTypeLabel = (value, english) => ORGANIZATION_BY_VALUE.get(value)?.[english ? 'en' : 'ar'] ?? value;
export const customizationLabel = (value, english) => CUSTOMIZATION_BY_VALUE.get(value)?.[english ? 'en' : 'ar'] ?? value;
