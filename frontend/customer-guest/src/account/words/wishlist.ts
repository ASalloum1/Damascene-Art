// «المفضلة» wording of the current site, in Arabic and English.
import { countWords } from '@shared/countWords.mjs';

export const WISHLIST_COPY = {
  ar: {
    title: 'المفضلة',
    subtitle: 'المنتجات التي حفظتها لتعود إليها.',
    count: (n: number) => countWords('savedProduct', n),
    removeLabel: (name: string) => `إزالة ${name} من المفضلة`,
    /** Under a saved product, and in its place after that. */
    remove: 'إزالة من المفضلة', bringBack: 'إعادته إلى المفضلة', taken: 'أزلته من المفضلة',
    emptyTitle: 'لا منتجات في المفضلة بعد',
    emptyText: 'احفظ المنتجات التي تعجبك بالضغط على القلب، لتجدها هنا متى عدت.',
    emptyAction: 'تصفّح المتجر',
    errorTitle: 'تعذّر تحميل المفضلة',
    loading: 'جارٍ تحميل المفضلة…',
  },
  en: {
    title: 'Wishlist',
    subtitle: 'The products you saved to come back to.',
    count: (n: number) => countWords('savedProduct', n, 'en'),
    removeLabel: (name: string) => `Remove ${name} from your wishlist`,
    remove: 'Remove from wishlist', bringBack: 'Put it back', taken: 'You removed it',
    emptyTitle: 'Your wishlist is empty',
    emptyText: 'Save the products you like with the heart, and they will be here when you come back.',
    emptyAction: 'Browse the shop',
    errorTitle: 'Could not load your wishlist',
    loading: 'Loading your wishlist…',
  },
};

/** Saving a product and taking it out, wherever it can be done. */
export const SAVING_WORDS = {
  ar: {
    /** The control keeps this name also when the product is saved: `aria-pressed` says which it is. */
    saveLabel: (name: string) => `إضافة ${name} إلى المفضلة`,
    signIn: 'سجّل الدخول لتحفظ المنتجات في المفضلة.',
    added: 'أُضيف المنتج إلى المفضلة.',
    removed: 'أُزيل المنتج من المفضلة.',
    notAdded: 'تعذّرت إضافة المنتج إلى المفضلة، أعد المحاولة.',
    notRemoved: 'تعذّرت إزالة المنتج من المفضلة، أعد المحاولة.',
  },
  en: {
    saveLabel: (name: string) => `Add ${name} to your wishlist`,
    signIn: 'Sign in to save products to your wishlist.',
    added: 'Added to wishlist.',
    removed: 'Removed from wishlist.',
    notAdded: 'Could not add the product to your wishlist. Try again.',
    notRemoved: 'Could not remove the product from your wishlist. Try again.',
  },
};
