export const AUTH_REQUIRED_PAGES = new Set([
  'cart',
  'wishlist',
  'checkout',
  'confirmation',
  'account',
  'addresses',
  'my-orders',
  'my-reviews',
  'custom',
  'scene-editor',
]);

export const GUEST_ONLY_PAGES = new Set(['login', 'register']);

// The pages a visitor passes on the way to signing in. The page that asked for it is kept on all of them.
export const SIGN_IN_PAGES = new Set(['login', 'google-sign-in', 'register', 'check-email', 'forgot-password']);

// Customers never choose or see the supplying branch (ADR 0041), so the shop has no branch filter.
export const DEFAULT_SHOP_FILTERS = Object.freeze({
  // «منتجات غير متوفرة حالياً» (#375): the sold-out products instead of the available ones.
  soldOut: false,
  categoryId: '',
  minPrice: '',
  maxPrice: '',
  minRating: 0,
  sort: 'newest',
});

const VALID_SHOP_SORTS = new Set(['newest', 'price-asc', 'price-desc', 'rating']);
// A sold-out product has no price, so its section has no price range and no price order (#375).
const SOLD_OUT_SORTS = new Set(['newest', 'rating']);
const VALID_SHOP_RATINGS = new Set([0, 3, 4]);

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
  '/login/google': 'google-sign-in',
  '/register': 'register',
  '/check-email': 'check-email',
  '/activate': 'activate',
  '/forgot-password': 'forgot-password',
  '/reset-password': 'reset-password',
  '/confirm-email': 'confirm-email',
  '/staff/login': 'staff-login',
  '/account': 'account',
  '/addresses': 'addresses',
  '/orders': 'my-orders',
  '/reviews': 'my-reviews',
  // Old links to the removed tracking page open «طلباتي» (#253).
  '/tracking': 'my-orders',
  '/wishlist': 'wishlist',
  '/custom-order': 'custom',
  '/about': 'about',
  '/contact': 'contact',
  '/branches': 'branches',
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
  'google-sign-in': '/login/google',
  register: '/register',
  'check-email': '/check-email',
  activate: '/activate',
  'forgot-password': '/forgot-password',
  'reset-password': '/reset-password',
  'confirm-email': '/confirm-email',
  'staff-login': '/staff/login',
  account: '/account',
  addresses: '/addresses',
  'my-orders': '/orders',
  'my-reviews': '/reviews',
  wishlist: '/wishlist',
  custom: '/custom-order',
  about: '/about',
  contact: '/contact',
  branches: '/branches',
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
  'google-sign-in': { ar: 'الدخول عبر Google', en: 'Sign in with Google' },
  register: { ar: 'إنشاء حساب', en: 'Create an account' },
  'check-email': { ar: 'افتح بريدك الإلكتروني', en: 'Check your email' },
  activate: { ar: 'تفعيل الحساب', en: 'Activate your account' },
  'forgot-password': { ar: 'نسيت كلمة المرور', en: 'Forgot password' },
  'reset-password': { ar: 'كلمة مرور جديدة', en: 'New password' },
  'confirm-email': { ar: 'تأكيد البريد الجديد', en: 'Confirm your new email' },
  'staff-login': { ar: 'دخول المدراء', en: 'Staff sign in' },
  account: { ar: 'حسابي', en: 'My Account' },
  addresses: { ar: 'عناويني', en: 'My Addresses' },
  'my-orders': { ar: 'طلباتي', en: 'My Orders' },
  'my-reviews': { ar: 'تقييماتي', en: 'My Reviews' },
  wishlist: { ar: 'المفضلة', en: 'Wishlist' },
  custom: { ar: 'طلب مخصص', en: 'Custom Order' },
  about: { ar: 'من نحن', en: 'About Us' },
  contact: { ar: 'تواصل معنا', en: 'Contact Us' },
  branches: { ar: 'فروعنا', en: 'Our branches' },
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

/**
 * The sold-out products a custom order opens with (#375): `?product=42` from a product's page, or
 * `?product=42,7&quantity=3,1` from checkout, which asks for all it refused.
 */
function askedProducts(query) {
  const quantities = (query.quantity ?? '').split(',');
  const products = new Map();
  (query.product ?? '').split(',').forEach((value, index) => {
    const id = normalizePositiveId(value);
    if (id && !products.has(id)) products.set(id, { id, quantity: normalizePositiveId(quantities[index]) ?? '1' });
  });
  return [...products.values()];
}

function normalizeNonNegativePrice(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  if (!text) return '';
  const num = Number(text);
  return Number.isFinite(num) && num >= 0 ? text : '';
}

/** The sort orders the shop offers for the available or the sold-out products. */
export const shopSorts = (soldOut) => (soldOut ? SOLD_OUT_SORTS : VALID_SHOP_SORTS);

export function parseShopQuery(query = {}) {
  const source = typeof query === 'string' ? searchToObject(query) : (query || {});
  const soldOut = source.sold_out === '1';
  const categoryId = normalizePositiveId(source.category) ?? '';
  const minPrice = soldOut ? '' : normalizeNonNegativePrice(source.min_price);
  const maxPrice = soldOut ? '' : normalizeNonNegativePrice(source.max_price);
  const parsedRating = Number(source.min_rating);
  const minRating = VALID_SHOP_RATINGS.has(parsedRating) ? parsedRating : 0;
  const sort = shopSorts(soldOut).has(source.sort) ? source.sort : 'newest';
  const parsedPage = Number.parseInt(source.page, 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  return {
    filters: {
      soldOut,
      categoryId,
      minPrice,
      maxPrice,
      minRating,
      sort,
    },
    page,
  };
}

export function serializeShopQuery(filters = DEFAULT_SHOP_FILTERS, page = 1) {
  const params = new URLSearchParams();
  const soldOut = filters?.soldOut === true;
  const categoryId = normalizePositiveId(filters?.categoryId);
  const minPrice = soldOut ? '' : normalizeNonNegativePrice(filters?.minPrice);
  const maxPrice = soldOut ? '' : normalizeNonNegativePrice(filters?.maxPrice);
  const minRating = Number(filters?.minRating) || 0;
  const sort = shopSorts(soldOut).has(filters?.sort) ? filters.sort : 'newest';
  const safePage = Number.isInteger(page) && page > 1 ? page : 1;

  if (soldOut) params.set('sold_out', '1');
  if (categoryId) params.set('category', categoryId);
  if (minPrice !== '') params.set('min_price', minPrice);
  if (maxPrice !== '') params.set('max_price', maxPrice);
  if (VALID_SHOP_RATINGS.has(minRating) && minRating > 0) params.set('min_rating', String(minRating));
  if (sort !== 'newest') params.set('sort', sort);
  if (safePage > 1) params.set('page', String(safePage));

  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

/** Whether the query contains a retired branch, stock or design parameter. */
export function hasRetiredShopParams(query) {
  return query?.store != null || query?.store_id != null || query?.in_stock != null || query?.variant != null;
}

export function parseStorefrontLocation(rawPathname = '/', rawSearch = '', historyState = null) {
  const pathname = normalizePathname(rawPathname);
  const query = searchToObject(rawSearch);

  const staticPageId = STATIC_PATH_TO_PAGE[pathname];
  if (staticPageId) {
    if (staticPageId === 'contact') {
      const productId = normalizePositiveId(query.product);
      return { pageId: 'contact', params: productId ? { productId } : null, query };
    }
    if (staticPageId === 'custom') {
      if (query.type === 'wholesale') return { pageId: 'custom', params: { type: 'wholesale' }, query };
      const products = askedProducts(query);
      return { pageId: 'custom', params: products.length ? { products } : null, query };
    }
    if (staticPageId === 'search') {
      const q = (query.q ?? '').trim();
      return { pageId: 'search', params: q ? { query: q } : null, query };
    }
    if (staticPageId === 'confirmation') {
      const order = historyState && typeof historyState === 'object' ? (historyState.order ?? null) : null;
      return { pageId: 'confirmation', params: order ? { order } : null, query };
    }
    if (staticPageId === 'check-email') {
      // The address a customer just signed up with: in this tab's history, never in the URL.
      const email = historyState && typeof historyState === 'object' ? historyState.email : null;
      return { pageId: 'check-email', params: typeof email === 'string' && email ? { email } : null, query };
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
      // `?rate=store` is the button of the email that asks for a store rating (#382).
      return { pageId: 'my-orders', params: query.rate === 'store' ? { orderId, rateStore: true } : { orderId }, query };
    }
    return { pageId: 'not-found', params: null, query };
  }

  // Old links to the removed tracking page open the order: its card and its page
  // hold the tracking stages (#253). The app replaces the URL on load.
  const trackingMatch = /^\/tracking\/([^/]+)$/.exec(pathname);
  if (trackingMatch) {
    const orderId = normalizePositiveId(trackingMatch[1]);
    if (orderId) {
      return { pageId: 'my-orders', params: { orderId }, query };
    }
    return { pageId: 'not-found', params: null, query };
  }

  return { pageId: 'not-found', params: null, query };
}

/**
 * The current address of a removed page's path, for a replace on load: `/tracking/:id`
 * becomes `/orders/:id` and `/tracking` becomes `/orders` (#253). Null for any other path.
 */
export function legacyStorefrontRedirect(rawPathname) {
  const pathname = normalizePathname(rawPathname);
  if (pathname === '/tracking') return '/orders';
  const trackingMatch = /^\/tracking\/([^/]+)$/.exec(pathname);
  if (!trackingMatch) return null;
  const orderId = normalizePositiveId(trackingMatch[1]);
  return orderId ? `/orders/${orderId}` : null;
}

export function buildStorefrontUrl(pageId, params = null) {
  if (pageId === 'contact') {
    const productId = normalizePositiveId(params?.productId);
    return productId ? `/contact?product=${productId}` : '/contact';
  }
  if (pageId === 'custom') {
    if (params?.type === 'wholesale') return '/custom-order?type=wholesale';
    const products = (params?.products ?? []).filter(({ id }) => normalizePositiveId(id));
    if (!products.length) return '/custom-order';
    const quantities = products.map(({ quantity }) => normalizePositiveId(quantity) ?? '1');
    const quantityQuery = quantities.some((quantity) => quantity !== '1') ? `&quantity=${quantities}` : '';
    return `/custom-order?product=${products.map(({ id }) => id)}${quantityQuery}`;
  }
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
    if (!orderId) return '/orders';
    return params.rateStore ? `/orders/${orderId}?rate=store` : `/orders/${orderId}`;
  }
  if (pageId === 'search') {
    const q = (params?.query ?? '').trim();
    if (!q) return '/search';
    const sp = new URLSearchParams();
    sp.set('q', q);
    return `/search?${sp.toString()}`;
  }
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
  if (['home', 'shop', 'scene-editor', 'custom', 'about', 'contact', 'branches'].includes(pageId)) {
    return pageId;
  }
  return null;
}
