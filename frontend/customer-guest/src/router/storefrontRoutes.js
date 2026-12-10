export const AUTH_REQUIRED_PAGES = new Set([
  'cart',
  'wishlist',
  'checkout',
  'confirmation',
  'account',
  'addresses',
  'my-orders',
  'my-reviews',
  'tracking',
  'custom',
  'scene-editor',
  // PROTOTYPE ONLY (#244): the wholesale page of variant B.
  'wholesale',
]);

export const GUEST_ONLY_PAGES = new Set(['login', 'register']);

export const DEFAULT_SHOP_FILTERS = Object.freeze({
  storeId: '',
  categoryId: '',
  minPrice: '',
  maxPrice: '',
  minRating: 0,
  inStockOnly: false,
  sort: 'newest',
});

const VALID_SHOP_SORTS = new Set(['newest', 'price-asc', 'price-desc', 'rating']);
const VALID_SHOP_RATINGS = new Set([0, 3, 4]);
const VALID_SCENE_TABS = new Set(['upload', 'catalog']);

const STATIC_PATH_TO_PAGE = {
  '/': 'home',
  '/shop': 'shop',
  '/categories': 'category',
  '/search': 'search',
  '/visual-search': 'visual',
  '/scene-editor': 'scene-editor',
  '/cart': 'cart',
  '/checkout': 'checkout',
  '/confirmation': 'confirmation',
  '/login': 'login',
  '/register': 'register',
  '/staff/login': 'staff-login',
  '/account': 'account',
  '/addresses': 'addresses',
  '/orders': 'my-orders',
  '/reviews': 'my-reviews',
  '/tracking': 'tracking',
  '/wishlist': 'wishlist',
  '/custom-order': 'custom',
  '/about': 'about',
  '/contact': 'contact',
  '/faq': 'faq',
  '/privacy': 'privacy',
  '/return-policy': 'return',
};

const PAGE_TO_STATIC_PATH = {
  home: '/',
  shop: '/shop',
  category: '/categories',
  search: '/search',
  visual: '/visual-search',
  'scene-editor': '/scene-editor',
  cart: '/cart',
  checkout: '/checkout',
  confirmation: '/confirmation',
  login: '/login',
  register: '/register',
  'staff-login': '/staff/login',
  account: '/account',
  addresses: '/addresses',
  'my-orders': '/orders',
  'my-reviews': '/reviews',
  tracking: '/tracking',
  wishlist: '/wishlist',
  custom: '/custom-order',
  about: '/about',
  contact: '/contact',
  faq: '/faq',
  privacy: '/privacy',
  return: '/return-policy',
};

const PAGE_TITLES = {
  home: { ar: 'الرئيسية', en: 'Home' },
  shop: { ar: 'المتجر', en: 'Shop' },
  product: { ar: 'تفاصيل المنتج', en: 'Product Details' },
  category: { ar: 'التصنيفات', en: 'Categories' },
  search: { ar: 'البحث', en: 'Search' },
  visual: { ar: 'البحث البصري', en: 'Visual Search' },
  'scene-editor': { ar: 'محرّر المشهد', en: 'Scene Editor' },
  cart: { ar: 'السلة', en: 'Cart' },
  checkout: { ar: 'إتمام الطلب', en: 'Checkout' },
  confirmation: { ar: 'تأكيد الطلب', en: 'Order Confirmation' },
  login: { ar: 'تسجيل الدخول', en: 'Sign in' },
  register: { ar: 'إنشاء حساب', en: 'Create an account' },
  'staff-login': { ar: 'دخول المدراء', en: 'Staff sign in' },
  account: { ar: 'حسابي', en: 'My Account' },
  addresses: { ar: 'عناويني', en: 'My Addresses' },
  'my-orders': { ar: 'طلباتي', en: 'My Orders' },
  'my-reviews': { ar: 'تقييماتي', en: 'My Reviews' },
  tracking: { ar: 'تتبع الطلب', en: 'Order Tracking' },
  wishlist: { ar: 'المفضلة', en: 'Wishlist' },
  custom: { ar: 'طلب مخصص', en: 'Custom Order' },
  wholesale: { ar: 'طلبات الجملة', en: 'Wholesale requests' },
  about: { ar: 'من نحن', en: 'About Us' },
  contact: { ar: 'تواصل معنا', en: 'Contact Us' },
  faq: { ar: 'الأسئلة الشائعة', en: 'FAQ' },
  privacy: { ar: 'الخصوصية', en: 'Privacy Policy' },
  return: { ar: 'سياسة الإرجاع', en: 'Return Policy' },
  'not-found': { ar: 'الصفحة غير موجودة (404)', en: 'Page Not Found (404)' },
};

const POSITIVE_INT_RE = /^[1-9]\d*$/;

function normalizePathname(rawPathname) {
  const pathname = String(rawPathname || '/').trim();
  if (!pathname || pathname === '/') return '/';
  const collapsed = pathname.replace(/\/+$/, '');
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

function searchToObject(rawSearch) {
  const params = new URLSearchParams(rawSearch || '');
  const out = {};
  for (const [key, value] of params.entries()) {
    out[key] = value;
  }
  return out;
}

function normalizePositiveId(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return POSITIVE_INT_RE.test(text) ? text : null;
}

function normalizeNonNegativePrice(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  if (!text) return '';
  const num = Number(text);
  return Number.isFinite(num) && num >= 0 ? text : '';
}

export function parseShopQuery(query = {}) {
  const source = typeof query === 'string' ? searchToObject(query) : (query || {});
  const storeId = normalizePositiveId(source.store) ?? '';
  const categoryId = normalizePositiveId(source.category) ?? '';
  const minPrice = normalizeNonNegativePrice(source.min_price);
  const maxPrice = normalizeNonNegativePrice(source.max_price);
  const parsedRating = Number(source.min_rating);
  const minRating = VALID_SHOP_RATINGS.has(parsedRating) ? parsedRating : 0;
  const inStockOnly = source.in_stock === '1' || source.in_stock === 'true';
  const sort = VALID_SHOP_SORTS.has(source.sort) ? source.sort : 'newest';
  const parsedPage = Number.parseInt(source.page, 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  return {
    filters: {
      storeId,
      categoryId,
      minPrice,
      maxPrice,
      minRating,
      inStockOnly,
      sort,
    },
    page,
  };
}

export function serializeShopQuery(filters = DEFAULT_SHOP_FILTERS, page = 1) {
  const params = new URLSearchParams();
  const storeId = normalizePositiveId(filters?.storeId);
  const categoryId = normalizePositiveId(filters?.categoryId);
  const minPrice = normalizeNonNegativePrice(filters?.minPrice);
  const maxPrice = normalizeNonNegativePrice(filters?.maxPrice);
  const minRating = Number(filters?.minRating) || 0;
  const sort = VALID_SHOP_SORTS.has(filters?.sort) ? filters.sort : 'newest';
  const safePage = Number.isInteger(page) && page > 1 ? page : 1;

  if (storeId) params.set('store', storeId);
  if (categoryId) params.set('category', categoryId);
  if (minPrice !== '') params.set('min_price', minPrice);
  if (maxPrice !== '') params.set('max_price', maxPrice);
  if (VALID_SHOP_RATINGS.has(minRating) && minRating > 0) params.set('min_rating', String(minRating));
  if (filters?.inStockOnly) params.set('in_stock', '1');
  if (sort !== 'newest') params.set('sort', sort);
  if (safePage > 1) params.set('page', String(safePage));

  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

export function parseStorefrontLocation(rawPathname = '/', rawSearch = '', historyState = null) {
  const pathname = normalizePathname(rawPathname);
  const query = searchToObject(rawSearch);

  // PROTOTYPE ONLY (#244): /wholesale exists only as `?variant=B` in a dev build;
  // without it the path stays unknown, as before. `?.` keeps Node tests working.
  if (pathname === '/wholesale') {
    const prototype = Boolean(import.meta.env?.DEV) && String(query.variant ?? '').toUpperCase() === 'B';
    return { pageId: prototype ? 'wholesale' : 'not-found', params: null, query };
  }

  const staticPageId = STATIC_PATH_TO_PAGE[pathname];
  if (staticPageId) {
    if (staticPageId === 'search') {
      const q = (query.q ?? '').trim();
      return { pageId: 'search', params: q ? { query: q } : null, query };
    }
    if (staticPageId === 'scene-editor') {
      const tab = VALID_SCENE_TABS.has(query.tab) ? query.tab : null;
      return { pageId: 'scene-editor', params: tab ? { tab } : null, query };
    }
    if (staticPageId === 'confirmation') {
      const order = historyState && typeof historyState === 'object' ? (historyState.order ?? null) : null;
      return { pageId: 'confirmation', params: order ? { order } : null, query };
    }
    return { pageId: staticPageId, params: null, query };
  }

  const productMatch = /^\/products\/([^/]+)$/.exec(pathname);
  if (productMatch) {
    const productId = normalizePositiveId(productMatch[1]);
    if (productId) {
      return { pageId: 'product', params: { productId }, query };
    }
    return { pageId: 'not-found', params: null, query };
  }

  const categoryMatch = /^\/categories\/([^/]+)$/.exec(pathname);
  if (categoryMatch) {
    const categoryId = normalizePositiveId(categoryMatch[1]);
    if (categoryId) {
      const categoryName = historyState && typeof historyState === 'object' ? historyState.categoryName : undefined;
      return {
        pageId: 'category',
        params: categoryName ? { categoryId, categoryName } : { categoryId },
        query,
      };
    }
    return { pageId: 'not-found', params: null, query };
  }

  const orderMatch = /^\/orders\/([^/]+)$/.exec(pathname);
  if (orderMatch) {
    const orderId = normalizePositiveId(orderMatch[1]);
    if (orderId) {
      return { pageId: 'my-orders', params: { orderId }, query };
    }
    return { pageId: 'not-found', params: null, query };
  }

  const trackingMatch = /^\/tracking\/([^/]+)$/.exec(pathname);
  if (trackingMatch) {
    const orderId = normalizePositiveId(trackingMatch[1]);
    if (orderId) {
      return { pageId: 'tracking', params: { orderId }, query };
    }
    return { pageId: 'not-found', params: null, query };
  }

  return { pageId: 'not-found', params: null, query };
}

export function buildStorefrontUrl(pageId, params = null) {
  if (pageId === 'product') {
    const productId = normalizePositiveId(params?.productId);
    return productId ? `/products/${productId}` : '/shop';
  }
  if (pageId === 'category') {
    const categoryId = normalizePositiveId(params?.categoryId);
    return categoryId ? `/categories/${categoryId}` : '/categories';
  }
  if (pageId === 'my-orders') {
    const orderId = normalizePositiveId(params?.orderId);
    return orderId ? `/orders/${orderId}` : '/orders';
  }
  if (pageId === 'tracking') {
    const orderId = normalizePositiveId(params?.orderId);
    return orderId ? `/tracking/${orderId}` : '/tracking';
  }
  if (pageId === 'search') {
    const q = (params?.query ?? '').trim();
    if (!q) return '/search';
    const sp = new URLSearchParams();
    sp.set('q', q);
    return `/search?${sp.toString()}`;
  }
  if (pageId === 'scene-editor') {
    const tab = VALID_SCENE_TABS.has(params?.tab) ? params.tab : 'upload';
    return tab === 'catalog' ? '/scene-editor?tab=catalog' : '/scene-editor';
  }
  // PROTOTYPE ONLY (#244): keep the variant so a sign-in round trip lands on the page.
  if (pageId === 'wholesale') return '/wholesale?variant=B';
  if (pageId === 'shop' && params?.search) {
    return `/shop${params.search}`;
  }
  return PAGE_TO_STATIC_PATH[pageId] ?? '/';
}

export function resolveHistoryAction({ fromUrl, toUrl, fromPage, toPage, replace = false }) {
  if (replace) return 'replace';
  if (fromPage === 'checkout' && toPage === 'confirmation') return 'replace';
  if (fromUrl === toUrl) return 'none';
  return 'push';
}

export function formatStorefrontTitle(pageId, { language = 'ar', entityTitle = '' } = {}) {
  const isEnglish = language === 'en';
  const fallback = PAGE_TITLES[pageId] ?? PAGE_TITLES['not-found'];
  const cleanEntity = String(entityTitle || '').trim();
  const pageTitle = cleanEntity || (isEnglish ? fallback.en : fallback.ar);

  if (pageId === 'staff-login') {
    return isEnglish
      ? `${pageTitle} | Staff Portal: Damascene Art`
      : `${pageTitle} | بوابة المدراء: فن دمشقي`;
  }
  return isEnglish
    ? `${pageTitle} | Customer Storefront: Damascene Art`
    : `${pageTitle} | متجر الزبائن: فن دمشقي`;
}

export function getActiveNavId(pageId) {
  if (pageId === 'product' || pageId === 'category') return 'shop';
  if (pageId === 'wholesale') return 'custom'; // PROTOTYPE ONLY (#244)
  if (['home', 'shop', 'scene-editor', 'custom', 'about', 'contact'].includes(pageId)) {
    return pageId;
  }
  return null;
}
