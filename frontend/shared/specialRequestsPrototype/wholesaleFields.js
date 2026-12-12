// PROTOTYPE ONLY (#244). Proposed fields of a wholesale request («طلب جملة»), shared by
// the storefront variants (which ask for them) and the staff variants (which show them).
// Nothing here exists on the server yet: the owner approves the field set with the variant.
//
// A wholesale request (superset, each customer variant asks for a subset):
// {
//   organization: { name, type },            // الجهة: اسمها ونوعها
//   contact: { name, phone },                // الشخص المسؤول ورقم هاتفه (البريد من حساب الزبون)
//   items: [{ product_id?, product?, category?, quantity, note? }],
//                                            // منتجات من المتجر، أو فئة وصفها الزبون، مع الكمية
//   budget: { amount, basis: 'total' | 'unit' } | null,
//   delivery: { date, city },                // موعد التسليم المطلوب ومدينته
//   customizations: ['logo', 'gift_wrap', 'card'],
//   notes, photo                             // ملاحظات وصورة مرجعية اختيارية (jpg/png/webp حتى 10 ميغابايت)
// }

// Round 1 (712570b0): a total of 10. Kept only so the unlisted round-1 variants still compile.
export const WHOLESALE_MIN_QUANTITY = 10;

// ROUND 2 (owner, 11 Dec): both request types share one line shape, and a wholesale
// request needs at least 2 of each product picked. The minimum is provisional: it will
// differ per product, which the customer is told, and the team agrees the details.
//
// A line: { product_id: number | null, quantity: number, description: string }
//   product_id null is «أخرى»: a product the store does not list, which the customer describes.
//   A custom order («طلب مخصص») labels the description «صِف ما تحتاجه»; a wholesale line
//   («طلب جملة») labels it «ملاحظة على هذا السطر». It is required only for «أخرى».
export const WHOLESALE_MIN_PER_PRODUCT = 2;
export const CUSTOM_MIN_PER_PRODUCT = 1;
export const OTHER_PRODUCT = { ar: 'أخرى', en: 'Other' };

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
  // Round 3 (owner, 58): «أخرى» opens a text box; its text is the request's `notes`,
  // which the admin reads under «ملاحظات الزبون».
  { value: 'other', ar: 'أخرى', en: 'Other' },
];

// Same stored values as the custom-order form: the category stays Arabic.
export const CATEGORIES = [
  { value: 'فسيفساء / موزاييك', ar: 'فسيفساء / موزاييك', en: 'Mosaic' },
  { value: 'خشب مطعّم بالصدف', ar: 'خشب مطعّم بالصدف', en: 'Mother-of-pearl inlaid wood' },
  { value: 'زجاج منفوخ', ar: 'زجاج منفوخ', en: 'Blown glass' },
  { value: 'بروكار حريري', ar: 'بروكار حريري', en: 'Silk brocade' },
  { value: 'نحاسيات', ar: 'نحاسيات', en: 'Copperware' },
  { value: 'أخرى', ar: 'أخرى', en: 'Other' },
];

// Stand-in catalog: the seeded demo products (CatalogSeeder), served from /storage.
// `name` is the seeded (English) name; `nameAr` is a stand-in Arabic name, because the
// owner wants product names in the customer's interface language (11 Dec) and the
// catalog has no Arabic names yet. Use productName() to show one.
export const STAND_IN_PRODUCTS = [
  { id: 1, name: 'Mosaic Mirror', nameAr: 'مرآة فسيفساء', category: 'فسيفساء / موزاييك', price: 95, image: '/storage/mosaic-mirror.jpg' },
  { id: 2, name: 'Wooden Box', nameAr: 'صندوق خشب مطعّم بالصدف', category: 'خشب مطعّم بالصدف', price: 42, image: '/storage/wooden-box.jpg' },
  { id: 3, name: 'Copper Tray', nameAr: 'صينية نحاسية', category: 'نحاسيات', price: 65, image: '/storage/copper-tray.jpg' },
  { id: 4, name: 'Damascus Lantern', nameAr: 'فانوس دمشقي', category: 'نحاسيات', price: 79, image: '/storage/damascus-lantern.jpg' },
  { id: 5, name: 'Ceramic Vase', nameAr: 'مزهرية خزفية', category: 'أخرى', price: 39, image: '/storage/ceramic-vase.jpg' },
  { id: 6, name: 'Wall Hanging', nameAr: 'معلّقة بروكار جدارية', category: 'بروكار حريري', price: 58, image: '/storage/wall-hanging.jpg' },
  { id: 7, name: 'Ramadan Candle Set', nameAr: 'طقم شموع رمضان', category: 'أخرى', price: 29, image: '/storage/ramadan-candle-set.jpg' },
  { id: 8, name: 'Gift Basket', nameAr: 'سلة هدايا', category: 'أخرى', price: 92, image: '/storage/gift-basket.jpg' },
];

const byValue = (list) => new Map(list.map((item) => [item.value, item]));
const ORGANIZATION_BY_VALUE = byValue(ORGANIZATION_TYPES);
const CUSTOMIZATION_BY_VALUE = byValue(CUSTOMIZATIONS);
const CATEGORY_BY_VALUE = byValue(CATEGORIES);
const PRODUCT_BY_ID = new Map(STAND_IN_PRODUCTS.map((product) => [product.id, product]));

export const organizationTypeLabel = (value, english) => ORGANIZATION_BY_VALUE.get(value)?.[english ? 'en' : 'ar'] ?? value;
export const customizationLabel = (value, english) => CUSTOMIZATION_BY_VALUE.get(value)?.[english ? 'en' : 'ar'] ?? value;
export const categoryLabel = (value, english) => CATEGORY_BY_VALUE.get(value)?.[english ? 'en' : 'ar'] ?? value;
export const standInProduct = (id) => PRODUCT_BY_ID.get(id) ?? null;

/** A product's name in the interface language; «أخرى» / "Other" for a line without a product. */
export function productName(productOrId, english) {
  const product = typeof productOrId === 'number' ? standInProduct(productOrId) : productOrId;
  if (!product) return english ? OTHER_PRODUCT.en : OTHER_PRODUCT.ar;
  return english ? product.name : (product.nameAr ?? product.name);
}

/** Sum of the line quantities. */
export const totalQuantity = (items) => items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
