import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SIGN_IN_PAGES,
  AUTH_REQUIRED_PAGES,
  GUEST_ONLY_PAGES,
  buildStorefrontUrl,
  formatStorefrontTitle,
  getActiveNavId,
  hasRetiredShopParams,
  legacyStorefrontRedirect,
  parseShopQuery,
  parseStorefrontLocation,
  resolveHistoryAction,
  serializeShopQuery,
} from '../src/router/storefrontRoutes.js';

test('the wholesale link survives a sign-in redirect without changing the general request form', () => {
  const { pageId, params } = parseStorefrontLocation('/custom-order', '?type=wholesale');
  assert.equal(buildStorefrontUrl(pageId, params), '/custom-order?type=wholesale');
  assert.equal(buildStorefrontUrl('custom'), '/custom-order');
});

test('only a product contact link carries a product through navigation and sign-in', () => {
  const { pageId, params } = parseStorefrontLocation('/contact', '?product=42');
  assert.deepEqual(params, { productId: '42' });
  assert.equal(buildStorefrontUrl(pageId, params), '/contact?product=42');
  assert.equal(buildStorefrontUrl('contact'), '/contact');
  assert.equal(parseStorefrontLocation('/contact', '?product=https://example.com/image.jpg').params, null);
});

test('an email link to rate the store for an order survives navigation and sign-in', () => {
  const { pageId, params } = parseStorefrontLocation('/orders/12', '?rate=store');
  assert.deepEqual(params, { orderId: '12', rateStore: true });
  assert.equal(buildStorefrontUrl(pageId, params), '/orders/12?rate=store');
  assert.equal(buildStorefrontUrl('my-orders', { orderId: '12' }), '/orders/12');
  assert.deepEqual(parseStorefrontLocation('/orders/12', '?rate=products').params, { orderId: '12' });
  assert.equal(parseStorefrontLocation('/orders', '?rate=store').params, null);
});

test('sold-out products open the custom order with those products, also after sign-in', () => {
  const { pageId, params } = parseStorefrontLocation('/custom-order', '?product=42');
  assert.equal(pageId, 'custom');
  assert.deepEqual(params, { products: [{ id: '42', quantity: '1' }] });
  assert.equal(buildStorefrontUrl(pageId, params), '/custom-order?product=42');
  assert.equal(parseStorefrontLocation('/custom-order', '?product=abc').params, null);

  // Checkout asks for all it refused, in the cart's quantities.
  const several = { products: [{ id: 42, quantity: 3 }, { id: 7 }, { id: null, quantity: 2 }] };
  assert.equal(buildStorefrontUrl('custom', several), '/custom-order?product=42,7&quantity=3,1');
  assert.deepEqual(parseStorefrontLocation('/custom-order', '?product=42,7&quantity=3,1').params, {
    products: [{ id: '42', quantity: '3' }, { id: '7', quantity: '1' }],
  });
  assert.deepEqual(parseStorefrontLocation('/custom-order', '?product=42,abc,7,42&quantity=-3,5').params, {
    products: [{ id: '42', quantity: '1' }, { id: '7', quantity: '1' }],
  });
  assert.equal(buildStorefrontUrl('custom', { products: [{ id: null }] }), '/custom-order');
});

test('the sold-out section keeps its link and drops every price choice, because its products show none', () => {
  const { filters, page } = parseShopQuery('sold_out=1&category=3&min_price=20&max_price=90&min_rating=4&sort=price-asc&page=2');
  assert.deepEqual(filters, { soldOut: true, categoryId: '3', minPrice: '', maxPrice: '', minRating: 4, sort: 'newest' });
  assert.equal(serializeShopQuery(filters, page), '?sold_out=1&category=3&min_rating=4&page=2');
  assert.equal(serializeShopQuery({ ...filters, minPrice: '20', sort: 'price-desc' }), '?sold_out=1&category=3&min_rating=4');
  assert.equal(parseShopQuery('sold_out=0').filters.soldOut, false);
  assert.equal(serializeShopQuery(parseShopQuery('').filters), '');
});

test('the public branches directory has its own URL, navigation entry and bilingual title', () => {
  assert.deepEqual(parseStorefrontLocation('/branches'), { pageId: 'branches', params: null, query: {} });
  assert.equal(buildStorefrontUrl('branches'), '/branches');
  assert.equal(AUTH_REQUIRED_PAGES.has('branches'), false);
  assert.equal(getActiveNavId('branches'), 'branches');
  assert.equal(formatStorefrontTitle('branches'), 'فروعنا | Damascene Art');
  assert.equal(formatStorefrontTitle('branches', { language: 'en' }), 'Our branches | Damascene Art');
});

test('the page after sign-up knows the address from the tab history, never from the URL', () => {
  assert.deepEqual(parseStorefrontLocation('/check-email', '', { email: 'huda@example.com' }).params, { email: 'huda@example.com' });
  assert.equal(parseStorefrontLocation('/check-email', '?email=huda@example.com').params, null);
  assert.equal(parseStorefrontLocation('/check-email', '', { email: 42 }).params, null);
  assert.equal(buildStorefrontUrl('check-email', { email: 'huda@example.com' }), '/check-email');
  assert.equal(buildStorefrontUrl('activate'), '/activate');
  assert.equal(formatStorefrontTitle('activate'), 'تفعيل الحساب | Damascene Art');
});

test('Google sends the customer back to a page of its own, which keeps the page they wanted', () => {
  assert.equal(parseStorefrontLocation('/login/google').pageId, 'google-sign-in');
  assert.equal(buildStorefrontUrl('google-sign-in'), '/login/google');
  assert.equal(SIGN_IN_PAGES.has('google-sign-in'), true);
  assert.equal(formatStorefrontTitle('google-sign-in'), 'الدخول عبر Google | Damascene Art');
  assert.equal(formatStorefrontTitle('google-sign-in', { language: 'en' }), 'Sign in with Google | Damascene Art');
});

test('a forgotten password has its two addresses, open to visitors and to a signed-in customer', () => {
  for (const [page, path, title] of [
    ['forgot-password', '/forgot-password', 'نسيت كلمة المرور'],
    ['reset-password', '/reset-password', 'كلمة مرور جديدة'],
  ]) {
    assert.deepEqual(parseStorefrontLocation(path), { pageId: page, params: null, query: {} });
    assert.equal(buildStorefrontUrl(page), path);
    assert.equal(AUTH_REQUIRED_PAGES.has(page) || GUEST_ONLY_PAGES.has(page), false);
    assert.equal(formatStorefrontTitle(page), `${title} | Damascene Art`);
  }
});

test('the link of a new email opens its page signed in or signed out', () => {
  assert.equal(parseStorefrontLocation('/confirm-email').pageId, 'confirm-email');
  assert.equal(buildStorefrontUrl('confirm-email'), '/confirm-email');
  assert.equal(formatStorefrontTitle('confirm-email', { language: 'en' }), 'Confirm your new email | Damascene Art');
  assert.equal(AUTH_REQUIRED_PAGES.has('confirm-email') || GUEST_ONLY_PAGES.has('confirm-email'), false);
});

test('parses clean static storefront paths and dynamic detail paths', () => {
  assert.deepEqual(parseStorefrontLocation('/', ''), { pageId: 'home', params: null, query: {} });
  assert.deepEqual(parseStorefrontLocation('/shop', ''), { pageId: 'shop', params: null, query: {} });
  assert.deepEqual(parseStorefrontLocation('/shop/', ''), { pageId: 'shop', params: null, query: {} });
  assert.deepEqual(parseStorefrontLocation('/products/42', ''), {
    pageId: 'product',
    params: { productId: '42' },
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/categories', ''), {
    pageId: 'category',
    params: null,
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/categories/7', ''), {
    pageId: 'category',
    params: { categoryId: '7' },
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/orders', ''), {
    pageId: 'my-orders',
    params: null,
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/orders/19', ''), {
    pageId: 'my-orders',
    params: { orderId: '19' },
    query: {},
  });
  // #245 (owner): a custom order or wholesale request has no details page; its row on «طلباتي» says it all.
  assert.equal(parseStorefrontLocation('/orders/requests/7', '').pageId, 'not-found');
  // Old tracking links open the corresponding order or the list.
  assert.deepEqual(parseStorefrontLocation('/tracking', ''), {
    pageId: 'my-orders',
    params: null,
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/tracking/19', ''), {
    pageId: 'my-orders',
    params: { orderId: '19' },
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/staff/login', ''), {
    pageId: 'staff-login',
    params: null,
    query: {},
  });
  assert.deepEqual(parseStorefrontLocation('/confirmation', '', { order: { id: 5 } }), {
    pageId: 'confirmation',
    params: { order: { id: 5 } },
    query: {},
  });
});

test('returns not-found for unknown paths and invalid dynamic identifiers', () => {
  assert.equal(parseStorefrontLocation('/non-existent', '').pageId, 'not-found');
  assert.equal(parseStorefrontLocation('/products', '').pageId, 'not-found');
  assert.equal(parseStorefrontLocation('/products/abc', '').pageId, 'not-found');
  assert.equal(parseStorefrontLocation('/products/0', '').pageId, 'not-found');
  assert.equal(parseStorefrontLocation('/categories/xyz', '').pageId, 'not-found');
  assert.equal(parseStorefrontLocation('/orders/-1', '').pageId, 'not-found');
  assert.equal(parseStorefrontLocation('/tracking/bad', '').pageId, 'not-found');
});

test('parses and serializes shop filters and search query; the scene editor keeps no URL state', () => {
  const shopParsed = parseStorefrontLocation(
    '/shop',
    '?store=2&category=5&min_price=10&max_price=200&min_rating=4&in_stock=1&sort=price-asc&page=2',
  );
  assert.equal(shopParsed.pageId, 'shop');
  // The shop always shows available products from one assortment (ADR 0041).
  assert.deepEqual(parseShopQuery(shopParsed.query), {
    filters: {
      soldOut: false,
      categoryId: '5',
      minPrice: '10',
      maxPrice: '200',
      minRating: 4,
      sort: 'price-asc',
    },
    page: 2,
  });

  // Default values are omitted from serialized query string.
  assert.equal(
    serializeShopQuery({
      categoryId: '5',
      minPrice: '',
      maxPrice: '',
      minRating: 0,
      sort: 'newest',
    }, 1),
    '?category=5',
  );
  assert.equal(
    serializeShopQuery({
      categoryId: '',
      minPrice: '',
      maxPrice: '',
      minRating: 0,
      sort: 'newest',
    }, 1),
    '',
  );

  // Only current filters, sort and page survive a legacy link.
  assert.equal(
    serializeShopQuery(parseShopQuery(shopParsed.query).filters, 2),
    '?category=5&min_price=10&max_price=200&min_rating=4&sort=price-asc&page=2',
  );
  assert.equal(serializeShopQuery({ ...parseShopQuery({}).filters, storeId: '3' }, 1), '');
  assert.equal(hasRetiredShopParams(shopParsed.query), true);
  assert.equal(hasRetiredShopParams({ in_stock: '0' }), true);
  assert.equal(hasRetiredShopParams({ variant: 'C' }), true);
  assert.equal(hasRetiredShopParams(parseStorefrontLocation('/shop', '?store_id=7&sort=rating').query), true);
  assert.equal(hasRetiredShopParams(parseStorefrontLocation('/shop', '?category=5&page=2').query), false);
  assert.equal(hasRetiredShopParams(undefined), false);

  const searchParsed = parseStorefrontLocation('/search', '?q=Copper+Tray');
  assert.deepEqual(searchParsed, {
    pageId: 'search',
    params: { query: 'Copper Tray' },
    query: { q: 'Copper Tray' },
  });

  // #255: A′ has no source tabs, so an old ?tab= link opens the editor and is not read.
  const sceneParsed = parseStorefrontLocation('/scene-editor', '?tab=catalog');
  assert.deepEqual(sceneParsed, {
    pageId: 'scene-editor',
    params: null,
    query: { tab: 'catalog' },
  });
});

test('builds clean URLs with Western digits and omits default query params', () => {
  assert.equal(buildStorefrontUrl('home'), '/');
  assert.equal(buildStorefrontUrl('shop'), '/shop');
  assert.equal(buildStorefrontUrl('product', { productId: 42 }), '/products/42');
  assert.equal(buildStorefrontUrl('category', { categoryId: 7 }), '/categories/7');
  assert.equal(buildStorefrontUrl('category'), '/categories');
  assert.equal(buildStorefrontUrl('my-orders'), '/orders');
  assert.equal(buildStorefrontUrl('my-orders', { orderId: 19 }), '/orders/19');
  assert.equal(buildStorefrontUrl('my-orders', { requestId: 7 }), '/orders');
  assert.equal(buildStorefrontUrl('tracking', { orderId: 19 }), '/');
  assert.equal(buildStorefrontUrl('search', { query: 'Copper Tray' }), '/search?q=Copper+Tray');
  assert.equal(buildStorefrontUrl('scene-editor', { tab: 'catalog' }), '/scene-editor');
  assert.equal(buildStorefrontUrl('scene-editor'), '/scene-editor');
  assert.equal(buildStorefrontUrl('confirmation'), '/confirmation');
  assert.equal(buildStorefrontUrl('staff-login'), '/staff/login');
});

test('enforces browser history policy for push vs replace vs noop', () => {
  // Normal page navigation pushes a new entry.
  assert.equal(
    resolveHistoryAction({ fromUrl: '/', toUrl: '/shop', fromPage: 'home', toPage: 'shop' }),
    'push',
  );
  // Navigating to the exact same URL does not push a duplicate entry.
  assert.equal(
    resolveHistoryAction({ fromUrl: '/account', toUrl: '/account', fromPage: 'account', toPage: 'account' }),
    'none',
  );
  // Checkout -> confirmation replaces checkout so Back never returns to checkout.
  assert.equal(
    resolveHistoryAction({ fromUrl: '/checkout', toUrl: '/confirmation', fromPage: 'checkout', toPage: 'confirmation' }),
    'replace',
  );
  // Explicit replace option (filters, tabs, login redirect, logout, guard redirect).
  assert.equal(
    resolveHistoryAction({ fromUrl: '/shop', toUrl: '/shop?sort=price-asc', fromPage: 'shop', toPage: 'shop', replace: true }),
    'replace',
  );
  // Protected pages include confirmation so Back after logout cannot expose order details.
  assert.equal(AUTH_REQUIRED_PAGES.has('confirmation'), true);
  assert.equal(AUTH_REQUIRED_PAGES.has('account'), true);
  assert.equal(AUTH_REQUIRED_PAGES.has('shop'), false);
});

test('formats unified document.title in Arabic and English with Western digits', () => {
  assert.equal(
    formatStorefrontTitle('home', { language: 'ar' }),
    'الرئيسية | Damascene Art',
  );
  assert.equal(
    formatStorefrontTitle('shop', { language: 'ar' }),
    'المتجر | Damascene Art',
  );
  assert.equal(
    formatStorefrontTitle('product', { language: 'ar', entityTitle: 'Copper Tray' }),
    'Copper Tray | Damascene Art',
  );
  assert.equal(
    formatStorefrontTitle('not-found', { language: 'ar' }),
    'الصفحة غير موجودة (404) | Damascene Art',
  );
  assert.equal(
    formatStorefrontTitle('home', { language: 'en' }),
    'Home | Damascene Art',
  );
  assert.equal(
    formatStorefrontTitle('not-found', { language: 'en' }),
    'Page Not Found (404) | Damascene Art',
  );
  assert.match(formatStorefrontTitle('staff-login'), / \| بوابة المدراء: Damascene Art$/);
  assert.match(formatStorefrontTitle('staff-login', { language: 'en' }), / \| Staff Portal: Damascene Art$/);
});

test('maps pages to active navbar link ids', () => {
  assert.equal(getActiveNavId('home'), 'home');
  assert.equal(getActiveNavId('shop'), 'shop');
  assert.equal(getActiveNavId('product'), 'shop');
  assert.equal(getActiveNavId('category'), 'shop');
  assert.equal(getActiveNavId('not-found'), null);
});

test('old tracking links are replaced by the order they track', () => {
  assert.equal(legacyStorefrontRedirect('/tracking/19'), '/orders/19');
  assert.equal(legacyStorefrontRedirect('/tracking'), '/orders');
  assert.equal(legacyStorefrontRedirect('/tracking/19/'), '/orders/19');
  assert.equal(legacyStorefrontRedirect('/tracking/bad'), null);
  assert.equal(legacyStorefrontRedirect('/orders/19'), null);
  assert.equal(AUTH_REQUIRED_PAGES.has('tracking'), false);
});

// #381: the invoice email's button, opened signed out, returns to its order after sign-in. What is
// kept in between is the page and its ID, so the address it builds is always one of this site's.
test('the page sign-in returns to is always one of this site', () => {
  const afterSignIn = (address) => {
    const { pathname, search } = new URL(address, 'https://shop.test');
    const { pageId, params } = parseStorefrontLocation(pathname, search);
    return new URL(buildStorefrontUrl(pageId, params), 'https://shop.test').href;
  };
  assert.equal(afterSignIn('/orders/12'), 'https://shop.test/orders/12');
  assert.equal(afterSignIn('/orders/12?next=https://evil.test'), 'https://shop.test/orders/12');
  for (const orderId of ['//evil.test', '/\\evil.test', 'https://evil.test', '%2F%2Fevil.test', '12/../..//evil.test']) {
    assert.equal(buildStorefrontUrl('my-orders', { orderId }), '/orders');
    assert.equal(new URL(afterSignIn(`/orders/${orderId}`)).origin, 'https://shop.test');
    assert.equal(buildStorefrontUrl(orderId), '/');
  }
});
