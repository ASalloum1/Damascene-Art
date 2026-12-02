import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRouteUrl,
  formatDocumentTitle,
  normalizeBasePath,
  resolveStaffRoute,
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
  { id: 'online-orders', slug: 'orders', roles: ['online-manager'], labels: { ar: 'طلبات الزبائن', en: 'Customer Orders' }, defaultTab: 'orders', tabsByRole: { 'online-manager': ['orders', 'returns'] } },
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
    formatDocumentTitle('إدارة المنتجات', 'لوحة الفرع', 'ar'),
    'إدارة المنتجات | لوحة الفرع — فن دمشقي',
  );
  assert.equal(
    formatDocumentTitle('Products', 'Branch Dashboard', 'en'),
    'Products | Branch Dashboard — Damascene Art',
  );
});
