import assert from 'node:assert/strict';
import { test } from 'node:test';
import { staffHome } from '../shared/staffNavigation.mjs';
import { buildNavigationOptions, notificationLocation, resolveStaffRoute } from '../shared/staffRouter.mjs';
import { pagesOf } from '../shared/staffShell/quickSearch.mjs';
import { ADMIN_FORBIDDEN_SLUGS, ADMIN_LEGACY_ALIASES, ADMIN_ROUTES, NAV_ITEMS } from '../Admin-panel/src/constants/navigation.js';
import { STORE_FORBIDDEN_SLUGS, STORE_ROUTES, getStoreLegacyAliases, menuItems, onlineManagerMenuItems } from '../store-manager-dashboard/src/data/menuData.js';

test('staff home uses only configured same-host sibling ports', () => {
  const location = new URL('http://127.0.0.1:18173/staff/login?next=%2Fstore%2F%3Fpage%3Dorders');
  assert.equal(staffHome('store-manager', location, { store: '18175', admin: '18174' }), 'http://127.0.0.1:18175/store/?page=orders');
  assert.equal(staffHome('admin', location, { store: '18175', admin: '18174' }), 'http://127.0.0.1:18174/admin/');
  assert.equal(staffHome('admin', new URL('http://example.test/staff/login?next=%2F%2Fevil.test'), {}), '/admin/');
  assert.equal(staffHome('store-manager', new URL('http://example.test/staff/login?next=%2Fstore%2F..%2Fadmin%2F'), {}), '/store/');
  assert.throws(() => staffHome('admin', location, { admin: 'invalid' }));
});

const ORIGIN = 'http://127.0.0.1:18174';

// A notification link as each app's header opens it: the link becomes a location
// in the portal, then the app's own route table resolves it.
function openAdminLink(link, basePath) {
  const location = notificationLocation(link, { origin: ORIGIN, basePath, portalPrefix: '/admin', role: 'admin' });
  if (!location) return null;
  return resolveStaffRoute({
    ...location,
    basePath,
    role: 'admin',
    routes: ADMIN_ROUTES,
    forbiddenSlugs: ADMIN_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/store'],
    legacyAliases: ADMIN_LEGACY_ALIASES,
  });
}

function openStoreLink(link, basePath, role) {
  const location = notificationLocation(link, { origin: ORIGIN, basePath, portalPrefix: '/store', role });
  if (!location) return null;
  return resolveStaffRoute({
    ...location,
    basePath,
    role,
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
    legacyAliases: getStoreLegacyAliases(role === 'online-manager'),
  });
}

function opened(resolved) {
  assert.equal(resolved?.status, 'ok', `expected a page, got ${resolved?.status}`);
  return { route: resolved.route.id, tab: resolved.tab, options: buildNavigationOptions(resolved, 0) };
}

// #243 N1: links stored before the fix name the record by path; the server now
// writes the query form. Both open the same page with the same record.
for (const basePath of ['/', '/admin/']) {
  test(`admin notifications keep both filters outside the sidebar (base ${basePath})`, () => {
    const resolved = openAdminLink('/admin/notifications?unread=1&category=financial', basePath);
    assert.equal(opened(resolved).route, 'notifications');
    assert.equal(resolved.query.unread, '1');
    assert.equal(resolved.query.category, 'financial');
    assert.equal(NAV_ITEMS.some(item => item.id === 'notifications'), false);
  });

  test(`admin order and low-stock notifications open their record (base ${basePath})`, () => {
    for (const link of ['/admin/orders/41', '/admin/orders?tab=all-orders&order=41']) {
      const target = opened(openAdminLink(link, basePath));
      assert.equal(target.route, 'orders', link);
      assert.equal(target.tab, 'all-orders', link);
      assert.equal(target.options.orderId, 41, link);
    }
    for (const link of ['/admin/products/7', '/admin/products?tab=warehouse&product=7']) {
      const target = opened(openAdminLink(link, basePath));
      assert.equal(target.route, 'products', link);
      assert.equal(target.tab, 'warehouse', link);
      assert.equal(target.options.productId, 7, link);
    }
  });
}

for (const basePath of ['/', '/store/']) {
  for (const [role, items] of [['store-manager', menuItems], ['online-manager', onlineManagerMenuItems]]) {
    test(`${role} notifications keep both filters outside the sidebar (base ${basePath})`, () => {
      const resolved = openStoreLink('/store/notifications?unread=1&category=financial', basePath, role);
      assert.equal(opened(resolved).route, 'notifications');
      assert.equal(resolved.query.unread, '1');
      assert.equal(resolved.query.category, 'financial');
      assert.equal(items.some(item => item.id === 'notifications'), false);
    });
  }

  test(`branch order and low-stock notifications open their record (base ${basePath})`, () => {
    for (const link of ['/store/orders/41', '/store/fulfillment-tasks?order=41']) {
      const target = opened(openStoreLink(link, basePath, 'store-manager'));
      assert.equal(target.route, 'order-fulfillment-tasks', link);
      assert.equal(target.options.orderId, 41, link);
    }
    const task = opened(openStoreLink('/store/fulfillment-tasks?allocation=12', basePath, 'store-manager'));
    assert.equal(task.route, 'order-fulfillment-tasks');
    assert.equal(task.options.allocationId, 12);
    // Stored before #243: the allocated-order notification named the page by its route id.
    assert.equal(opened(openStoreLink('/store/order-fulfillment-tasks', basePath, 'store-manager')).route, 'order-fulfillment-tasks');
    for (const link of ['/store/products/7', '/store/products?tab=inventory&product=7']) {
      const target = opened(openStoreLink(link, basePath, 'store-manager'));
      assert.equal(target.route, 'products', link);
      assert.equal(target.tab, 'inventory', link);
      assert.equal(target.options.productId, 7, link);
    }
  });

  test(`an online manager opens a path-form order on its own orders page (base ${basePath})`, () => {
    const target = opened(openStoreLink('/store/orders/41', basePath, 'online-manager'));
    assert.equal(target.route, 'online-orders');
    assert.equal(target.tab, 'orders');
    assert.equal(target.options.orderId, 41);
  });
}

test('a notification link that names no page does not resolve', () => {
  assert.notEqual(openAdminLink('/admin/no-such-page', '/')?.status, 'ok');
  assert.notEqual(openAdminLink('/admin/orders/not-a-number', '/')?.status, 'ok');
  assert.equal(notificationLocation('https://evil.test/admin/orders/4', { origin: ORIGIN, basePath: '/', portalPrefix: '/admin', role: 'admin' }), null);
  assert.equal(notificationLocation('', { origin: ORIGIN, basePath: '/', portalPrefix: '/admin', role: 'admin' }), null);
  assert.equal(notificationLocation('http://[', { origin: ORIGIN, basePath: '/', portalPrefix: '/admin', role: 'admin' }), null);
});

// #243 N2: the server names the settlement `settlement=`; the pages read `settlementId`.
test('settlement notifications select their settlement', () => {
  const admin = opened(openAdminLink('/admin/?page=branch-settlements&settlement=9', '/'));
  assert.equal(admin.route, 'reports');
  assert.equal(admin.tab, 'settlements');
  assert.equal(admin.options.settlementId, 9);

  for (const role of ['store-manager', 'online-manager']) {
    const store = opened(openStoreLink('/store/?page=settlements&settlement=9&event=3', '/store/', role));
    assert.equal(store.route, 'reports', role);
    assert.equal(store.tab, 'settlements', role);
    assert.equal(store.options.settlementId, 9, role);
  }
});

const tabsOf = (route, role) => route.tabsByRole?.[role] ?? route.tabs ?? [];

test('every page and part that the quick search names is one the role can open', () => {
  for (const [role, routes, items] of [
    ['admin', ADMIN_ROUTES, NAV_ITEMS], ['store-manager', STORE_ROUTES, menuItems], ['online-manager', STORE_ROUTES, onlineManagerMenuItems],
  ]) {
    const { pages, parts } = pagesOf(role, items, (_, en) => en);
    for (const { go: [id, options], title } of [...pages, ...parts]) {
      const route = routes.find((item) => item.id === id && item.roles.includes(role));
      assert.ok(route, `${role}: ${id}`);
      if (options) assert.ok(tabsOf(route, role).includes(options.tab), `${role}: ${id} ${options.tab}`);
      else assert.equal(title, route.labels.en, `${role}: ${id}`);
    }
    // A tab that a role gets later must be found too. The one a page opens on may go by the page's name.
    const named = parts.map(({ go: [id, { tab }] }) => `${id}/${tab}`);
    const tabs = routes.filter((route) => route.roles.includes(role))
      .flatMap((route) => tabsOf(route, role).filter((tab) => tab !== route.defaultTab).map((tab) => `${route.id}/${tab}`));
    assert.deepEqual(tabs.filter((tab) => !named.includes(tab)), [], role);
  }
});
