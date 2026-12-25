// «المفضلة» wording of the current site, in Arabic and English. What a press says is in useHeart.ts.
import { countWords } from '@shared/countWords.mjs';

export const WISHLIST_COPY = {
  ar: {
    title: 'المفضلة',
    subtitle: 'المنتجات التي حفظتها لتعود إليها.',
    count: (n: number) => countWords('savedProduct', n),
    removeLabel: (name: string) => `إزالة ${name} من المفضلة`,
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
    emptyTitle: 'Your wishlist is empty',
    emptyText: 'Save the products you like with the heart, and they will be here when you come back.',
    emptyAction: 'Browse the shop',
    errorTitle: 'Could not load your wishlist',
    loading: 'Loading your wishlist…',
  },
};
