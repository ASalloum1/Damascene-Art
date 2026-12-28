import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNavigationOptions,
  buildRouteUrl,
  formatDocumentTitle,
  normalizeBasePath,
  parsePositiveIntParam,
  resolveStaffRoute,
  samePageUnder,
} from './staffRouter.mjs';

const STORE_ROUTES = [
  { id: 'dashboard', slug: '', roles: ['store-manager', 'online-manager'], labels: { ar: 'الرئيسية', en: 'Home' } },
  {
    id: 'products',
    slug: 'products',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'إدارة المنتجات', en: 'Products' },
    defaultTab: 'catalog',
    tabsByRole: {
      'store-manager': ['catalog', 'inventory', 'transfers', 'requests'],
      'online-manager': ['catalog', 'inventory', 'transfers', 'review-requests', 'my-requests'],
    },
  },
  { id: 'order-fulfillment-tasks', slug: 'fulfillment-tasks', roles: ['store-manager'], labels: { ar: 'طلبات التجهيز', en: 'Fulfillment Tasks' } },
  { id: 'pos', slug: 'pos', roles: ['store-manager'], labels: { ar: 'بيع حضوري', en: 'Point of Sale' } },
  { id: 'returns', slug: 'returns', roles: ['store-manager'], labels: { ar: 'الإرجاعات والتالف', en: 'Returns & Damaged' } },
  { id: 'online-orders', slug: 'orders', roles: ['online-manager'], labels: { ar: 'طلبات العملاء', en: 'Customer Orders' }, defaultTab: 'orders', tabsByRole: { 'online-manager': ['orders', 'returns'] } },
  { id: 'daily-log', slug: 'daily-log', roles: ['store-manager', 'online-manager'], labels: { ar: 'السجل اليومي', en: 'Daily Log' } },
  { id: 'reviews', slug: 'reviews', roles: ['online-manager'], labels: { ar: 'التقييمات والمراجعات', en: 'Reviews & Ratings' } },
  { id: 'coupons', slug: 'coupons', roles: ['online-manager'], labels: { ar: 'الكوبونات', en: 'Coupons' } },
  { id: 'profile', slug: 'profile', roles: ['store-manager', 'online-manager'], labels: { ar: 'الملف الشخصي', en: 'Profile' } },
];

const STORE_FORBIDDEN_SLUGS = ['users', 'stores', 'warehouse-stock'];

test('normalizeBasePath handles root and prefixed bases', () => {
  assert.equal(normalizeBasePath('/'), '/');
  assert.equal(normalizeBasePath('/store'), '/store/');
  assert.equal(normalizeBasePath('/store/'), '/store/');
  assert.equal(normalizeBasePath('/admin/'), '/admin/');
});

test('buildRouteUrl builds clean URLs with optional query params', () => {
  assert.equal(buildRouteUrl('/store/', ''), '/store/');
  assert.equal(buildRouteUrl('/store/', 'products', { tab: 'transfers' }), '/store/products?tab=transfers');
  assert.equal(buildRouteUrl('/', 'users'), '/users');
  assert.equal(buildRouteUrl('/admin/', 'daily-log', { store_id: '2' }), '/admin/daily-log?store_id=2');
});

test('resolveStaffRoute distinguishes allowed, 403 forbidden, and 404 unknown routes', () => {
  // Allowed route for branch manager
  const ok = resolveStaffRoute({
    pathname: '/store/products',
    search: '?tab=transfers',
    basePath: '/store/',
    role: 'store-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
  });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.route.id, 'products');
  assert.equal(ok.tab, 'transfers');

  // Known route belonging to online-manager -> 403 for branch manager
  const forbiddenCoupons = resolveStaffRoute({
    pathname: '/store/coupons',
    search: '',
    basePath: '/store/',
    role: 'store-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
  });
  assert.equal(forbiddenCoupons.status, 'forbidden');

  // Known route belonging to branch manager -> 403 for online manager
  const forbiddenPos = resolveStaffRoute({
    pathname: '/store/pos',
    search: '',
    basePath: '/store/',
    role: 'online-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
  });
  assert.equal(forbiddenPos.status, 'forbidden');

  // Foreign portal prefix -> 403, never stripped as local route
  const foreignPortal = resolveStaffRoute({
    pathname: '/admin/users',
    search: '',
    basePath: '/',
    role: 'store-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
  });
  assert.equal(foreignPortal.status, 'forbidden');

  // Unknown route -> 404
  const notFound = resolveStaffRoute({
    pathname: '/store/does-not-exist',
    search: '',
    basePath: '/store/',
    role: 'store-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
  });
  assert.equal(notFound.status, 'not-found');
});

test('resolveStaffRoute normalizes legacy ?page= query links with replaceState flag', () => {
  const legacy = resolveStaffRoute({
    pathname: '/store/',
    search: '?page=stock-transfers&orderId=42',
    basePath: '/store/',
    role: 'store-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    legacyAliases: {
      'stock-transfers': { routeId: 'products', tab: 'transfers' },
    },
  });
  assert.equal(legacy.status, 'ok');
  assert.equal(legacy.route.id, 'products');
  assert.equal(legacy.tab, 'transfers');
  assert.equal(legacy.needsReplace, true);
  assert.equal(legacy.canonicalUrl, '/store/products?orderId=42&tab=transfers');
});

test('formatDocumentTitle uses unified format in Arabic and English', () => {
  assert.equal(
    formatDocumentTitle('إدارة المنتجات', 'لوحة الفرع'),
    'إدارة المنتجات | لوحة الفرع: Damascene Art',
  );
  assert.equal(
    formatDocumentTitle('Products', 'Branch Dashboard'),
    'Products | Branch Dashboard: Damascene Art',
  );
});

test('parsePositiveIntParam validates positive integer strings and rejects invalid values', () => {
  assert.equal(parsePositiveIntParam('42'), 42);
  assert.equal(parsePositiveIntParam(7), 7);
  assert.equal(parsePositiveIntParam(' 15 '), 15);
  assert.equal(parsePositiveIntParam('0'), null);
  assert.equal(parsePositiveIntParam('-3'), null);
  assert.equal(parsePositiveIntParam('abc'), null);
  assert.equal(parsePositiveIntParam('12.5'), null);
  assert.equal(parsePositiveIntParam(''), null);
  assert.equal(parsePositiveIntParam(null), null);
  assert.equal(parsePositiveIntParam(undefined), null);
});

test('buildNavigationOptions normalizes short and *Id deep-link params while preserving filters, tab, and local navNonce', () => {
  const fromShortKeys = buildNavigationOptions({
    tab: 'support',
    query: {
      conversation: '19',
      order: '88',
      allocation: '104',
      store_id: '2',
      date: '2026-12-03',
    },
  }, 5);

  assert.equal(fromShortKeys.tab, 'support');
  assert.equal(fromShortKeys.conversationId, 19);
  assert.equal(fromShortKeys.orderId, 88);
  assert.equal(fromShortKeys.allocationId, 104);
  assert.equal(fromShortKeys.store_id, '2');
  assert.equal(fromShortKeys.date, '2026-12-03');
  assert.equal(fromShortKeys.navNonce, 5);

  const fromLongKeys = buildNavigationOptions({
    tab: 'fulfillment',
    query: {
      conversationId: '21',
      orderId: '99',
      allocationId: '105',
      navNonce: '999',
    },
  }, 8);

  assert.equal(fromLongKeys.conversationId, 21);
  assert.equal(fromLongKeys.orderId, 99);
  assert.equal(fromLongKeys.allocationId, 105);
  assert.equal(fromLongKeys.navNonce, 8);
});

test('buildNavigationOptions drops invalid IDs and falls back from invalid *Id to valid short key', () => {
  const invalidOnly = buildNavigationOptions({
    tab: 'internal',
    query: {
      conversationId: 'not-a-number',
      order: '0',
      allocationId: '-4',
      filter: 'open',
    },
  }, 3);

  assert.equal('conversationId' in invalidOnly, false);
  assert.equal('orderId' in invalidOnly, false);
  assert.equal('allocationId' in invalidOnly, false);
  assert.equal(invalidOnly.filter, 'open');
  assert.equal(invalidOnly.navNonce, 3);

  const fallback = buildNavigationOptions({
    tab: 'internal',
    query: {
      conversationId: 'bad',
      conversation: '33',
    },
  }, 4);
  assert.equal(fallback.conversationId, 33);
});

test('resolveStaffRoute preserves query params across legacy notification aliases in standalone and prefixed bases', () => {
  const legacyBranchTask = resolveStaffRoute({
    pathname: '/store/',
    search: '?page=order-fulfillment-tasks&allocation=77&order=12',
    basePath: '/store/',
    role: 'store-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    legacyAliases: {
      'order-fulfillment-tasks': { routeId: 'order-fulfillment-tasks' },
    },
  });
  assert.equal(legacyBranchTask.status, 'ok');
  assert.equal(legacyBranchTask.route.id, 'order-fulfillment-tasks');
  assert.equal(legacyBranchTask.canonicalUrl, '/store/fulfillment-tasks?allocation=77&order=12');
  assert.equal(legacyBranchTask.needsReplace, true);

  const options = buildNavigationOptions(legacyBranchTask, 2);
  assert.equal(options.allocationId, 77);
  assert.equal(options.orderId, 12);
  assert.equal(options.navNonce, 2);

  const standaloneReturn = resolveStaffRoute({
    pathname: '/',
    search: '?page=return-followups&order=55',
    basePath: '/',
    role: 'online-manager',
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    legacyAliases: {
      'return-followups': { routeId: 'online-orders', tab: 'returns' },
    },
  });
  assert.equal(standaloneReturn.status, 'ok');
  assert.equal(standaloneReturn.route.id, 'online-orders');
  assert.equal(standaloneReturn.tab, 'returns');
  assert.equal(standaloneReturn.canonicalUrl, '/orders?order=55&tab=returns');
  assert.equal(buildNavigationOptions(standaloneReturn, 1).orderId, 55);
});

test('an address that only opens or closes a record leaves the page under it', () => {
  const list = '/store/products?tab=inventory&status=low';
  assert.equal(samePageUnder(`${list}&product=5`, list), true);
  assert.equal(samePageUnder('/store/products?product=5&status=low&tab=inventory', list), true);
  assert.equal(samePageUnder('/admin/orders?open=DA-1&customer=3', '/admin/orders?open=DA-2'), true);
  assert.equal(samePageUnder('/store/returns?receipt=POS-000004', '/store/returns'), true);
  assert.equal(samePageUnder('/admin/products?tab=transfers&transfer=7', '/admin/products?tab=transfers'), true);
  assert.equal(samePageUnder('/admin/products?tab=requests&requestId=restock-7', '/admin/products?tab=requests&requestId=4'), true);
  assert.equal(samePageUnder('/admin/stores?branch=3', '/admin/stores'), true);
  assert.equal(samePageUnder('/admin/messages?tab=support&conversationId=7', '/admin/messages?tab=support&conversationId=9'), true);
  assert.equal(samePageUnder('/store/messages?section=fulfillment&task=12', '/store/messages?section=fulfillment'), true);
  assert.equal(samePageUnder('/admin/reviews?queue=all&review=product-7', '/admin/reviews?queue=all'), true);
  assert.equal(samePageUnder(`${list}&product=5`, '/store/products?tab=catalog&status=low'), false);
  assert.equal(samePageUnder('/store/orders', '/store/products'), false);
});
