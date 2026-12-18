// Copy shared by the «المفضلة» variants B and C (#250). The removal toast keeps the
// owner-approved text «أُزيل المنتج من المفضلة.» (#96).
import { formatNumber } from '../format.js';

export const WISHLIST_COPY = {
  ar: {
    title: 'المفضلة',
    subtitle: 'المنتجات التي حفظتها لتعود إليها.',
    view: 'عرض المنتج',
    remove: 'إزالة',
    removeLabel: (name) => `إزالة ${name} من المفضلة`,
    viewLabel: (name) => `عرض ${name}`,
    removed: 'أُزيل المنتج من المفضلة.',
    removeFailed: 'تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.',
    inStock: 'متوفر',
    outOfStock: 'غير متوفر حالياً',
    oldPrice: 'السعر السابق',
    emptyTitle: 'لا منتجات في المفضلة بعد',
    emptyText: 'احفظ المنتجات التي تعجبك بالضغط على القلب، لتجدها هنا متى عدت.',
    emptyAction: 'استكشاف المتجر',
    errorTitle: 'تعذّر تحميل المفضلة',
    errorText: 'تحقّق من اتصالك ثم أعد المحاولة.',
    retry: 'إعادة المحاولة',
    loading: 'جارٍ تحميل المفضلة…',
    keepBrowsing: 'متابعة التسوق',
  },
  en: {
    title: 'Wishlist',
    subtitle: 'The products you saved to come back to.',
    view: 'View product',
    remove: 'Remove',
    removeLabel: (name) => `Remove ${name} from your wishlist`,
    viewLabel: (name) => `View ${name}`,
    removed: 'Removed from your wishlist.',
    removeFailed: 'The product could not be removed from your wishlist. Please try again.',
    inStock: 'In stock',
    outOfStock: 'Currently unavailable',
    oldPrice: 'Previous price',
    emptyTitle: 'Your wishlist is empty',
    emptyText: 'Save the products you like with the heart, and they will be here when you come back.',
    emptyAction: 'Browse the shop',
    errorTitle: 'Your wishlist could not be loaded',
    errorText: 'Check your connection, then try again.',
    retry: 'Try again',
    loading: 'Loading your wishlist…',
    keepBrowsing: 'Continue shopping',
  },
};

/** "1 saved product" / "4 saved products" (Arabic: منتج محفوظ، منتجان محفوظان، 4 منتجات محفوظة، 11 منتجًا محفوظًا). */
export function savedCount(count, lang) {
  const n = Number(count) || 0;
  if (lang === 'en') return `${formatNumber(n, lang)} saved ${n === 1 ? 'product' : 'products'}`;
  if (n === 1) return 'منتج واحد محفوظ';
  if (n === 2) return 'منتجان محفوظان';
  if (n >= 3 && n <= 10) return `${formatNumber(n, lang)} منتجات محفوظة`;
  return `${formatNumber(n, lang)} منتجًا محفوظًا`;
}
