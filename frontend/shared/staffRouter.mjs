import { STORE_NAME } from './storeBrand.mjs';

export function normalizeBasePath(basePath = '/') {
  const trimmed = String(basePath || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function buildRouteUrl(basePath, slug = '', query = {}) {
  const base = normalizeBasePath(basePath);
  const cleanSlug = String(slug || '').replace(/^\/+|\/+$/g, '');
  const pathname = cleanSlug ? `${base}${cleanSlug}` : base;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function formatDocumentTitle(pageTitle, portalTitle) {
  return `${pageTitle} | ${portalTitle}: ${STORE_NAME}`;
}

export function parsePositiveIntParam(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** The parts of the address that open a record: an order or a parcel, its customer, a product, a transfer, a product request, a branch, a purchase that is returned, a review, a custom request. */
export const OPENERS = Object.freeze(['open', 'customer', 'product', 'productId', 'transfer', 'transferId', 'requestId', 'branch', 'receipt', 'invoice', 'posDraft', 'conversation', 'conversationId', 'task', 'review', 'request', 'user']);

/** Whether two addresses differ only in what is open over the page, so the page under it stays as it is (#404). */
export function samePageUnder(from, to) {
  const under = (address) => {
    const url = new URL(address, 'http://staff.local');
    OPENERS.forEach((key) => url.searchParams.delete(key));
    url.searchParams.sort();
    return `${url.pathname}?${url.searchParams}`;
  };
  return under(from) === under(to);
}

export function buildNavigationOptions(routeState, navNonce = 0) {
  const query = { ...(routeState?.query || {}) };
  const conversationId = parsePositiveIntParam(query.conversationId) ?? parsePositiveIntParam(query.conversation);
  const orderId = parsePositiveIntParam(query.orderId) ?? parsePositiveIntParam(query.order);
  const allocationId = parsePositiveIntParam(query.allocationId) ?? parsePositiveIntParam(query.allocation);
  // Server links name the record `settlement=` and `product=`; the pages read the `…Id` options.
  const settlementId = parsePositiveIntParam(query.settlementId) ?? parsePositiveIntParam(query.settlement);
  const productId = parsePositiveIntParam(query.productId) ?? parsePositiveIntParam(query.product);
  const transferId = parsePositiveIntParam(query.transferId) ?? parsePositiveIntParam(query.transfer);

  delete query.conversationId;
  delete query.orderId;
  delete query.allocationId;
  delete query.settlementId;
  delete query.productId;
  delete query.transferId;
  delete query.navNonce;

  return {
    ...query,
    ...(routeState?.tab ? { tab: routeState.tab } : {}),
    ...(conversationId !== null ? { conversationId } : {}),
    ...(orderId !== null ? { orderId } : {}),
    ...(allocationId !== null ? { allocationId } : {}),
    ...(settlementId !== null ? { settlementId } : {}),
    ...(productId !== null ? { productId } : {}),
    ...(transferId !== null ? { transferId } : {}),
    navNonce,
  };
}

// Notification links stored before #243 named a record by path (`/admin/orders/5`,
// `/store/products/9`), which no route matches. Each becomes its page with the record in
// the query, per role; the server now writes these query forms itself.
const RECORD_PATH = /^\/(orders|products)\/([1-9]\d*)\/?$/;
const RECORD_PAGES = {
  admin: {
    orders: (id) => ({ slug: 'orders', query: { tab: 'all-orders', order: id } }),
    products: (id) => ({ slug: 'products', query: { tab: 'warehouse', product: id } }),
  },
  // A branch manager has no orders page; its order work is the fulfillment tasks page.
  'store-manager': {
    orders: (id) => ({ slug: 'fulfillment-tasks', query: { order: id } }),
    products: (id) => ({ slug: 'products', query: { tab: 'inventory', product: id } }),
  },
  'online-manager': {
    orders: (id) => ({ slug: 'orders', query: { tab: 'orders', order: id } }),
    products: (id) => ({ slug: 'products', query: { tab: 'inventory', product: id } }),
  },
};

/**
 * Where a staff notification's `link` points in this portal, as the `{ pathname, search }`
 * the app's route resolver reads, or null for a missing, malformed or cross-origin link.
 * Server links carry the portal prefix (`/admin/...`, `/store/...`); an app served at `/`
 * drops it.
 *
 * @param link the notification's `link`
 * @param origin the page's origin
 * @param basePath the app's base path (`/`, `/admin/`, `/store/`)
 * @param portalPrefix `/admin` or `/store`
 * @param role the signed-in staff role, which picks the page of a path-form record link
 */
export function notificationLocation(link, { origin, basePath = '/', portalPrefix, role }) {
  if (typeof link !== 'string' || !link.trim()) return null;
  let parsed;
  try {
    parsed = new URL(link, origin);
    if (parsed.origin !== new URL(origin).origin) return null;
  } catch {
    return null;
  }

  const inPortal = parsed.pathname === portalPrefix || parsed.pathname.startsWith(`${portalPrefix}/`);
  if (!inPortal) return { pathname: parsed.pathname, search: parsed.search };

  let portalPath = parsed.pathname.slice(portalPrefix.length) || '/';
  let search = parsed.search;
  const record = RECORD_PATH.exec(portalPath);
  const page = record ? RECORD_PAGES[role]?.[record[1]]?.(record[2]) : null;
  if (page) {
    const params = new URLSearchParams(parsed.search);
    for (const [key, value] of Object.entries(page.query)) {
      if (!params.has(key)) params.set(key, value);
    }
    portalPath = `/${page.slug}`;
    search = `?${params.toString()}`;
  }

  const base = normalizeBasePath(basePath);
  const pathname = base === '/' ? portalPath : `${base}${portalPath.replace(/^\/+/, '')}`;
  return { pathname, search };
}

export function pushRoute(url) {
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === url) return;
  const staffIndex = (window.history.state?.staffIndex ?? 0) + 1;
  window.history.pushState({ staffRoute: url, staffIndex }, '', url);
}

export function replaceRoute(url) {
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === url) return;
  const staffIndex = window.history.state?.staffIndex ?? 0;
  window.history.replaceState({ staffRoute: url, staffIndex }, '', url);
}

function stripBase(pathname, basePath) {
  const base = normalizeBasePath(basePath);
  const cleanPath = String(pathname || '/');
  if (base === '/') {
    return cleanPath.replace(/^\/+|\/+$/g, '');
  }
  const baseNoSlash = base.slice(0, -1);
  if (cleanPath === baseNoSlash || cleanPath === base) {
    return '';
  }
  if (cleanPath.startsWith(base)) {
    return cleanPath.slice(base.length).replace(/\/+$/g, '');
  }
  return null;
}

export function resolveStaffRoute({
  pathname,
  search = '',
  basePath = '/',
  role,
  routes = [],
  forbiddenSlugs = [],
  foreignPrefixes = [],
  legacyAliases = {},
}) {
  const cleanPathname = String(pathname || '/');

  for (const prefix of foreignPrefixes) {
    const cleanPrefix = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    if (cleanPathname === cleanPrefix || cleanPathname.startsWith(`${cleanPrefix}/`)) {
      return {
        status: 'forbidden',
        route: null,
        tab: null,
        query: {},
        canonicalUrl: `${cleanPathname}${search}`,
        needsReplace: false,
      };
    }
  }

  const relativeSlug = stripBase(cleanPathname, basePath);
  if (relativeSlug === null) {
    return {
      status: 'not-found',
      route: null,
      tab: null,
      query: {},
      canonicalUrl: `${cleanPathname}${search}`,
      needsReplace: false,
    };
  }

  const params = new URLSearchParams(search || '');
  const query = Object.fromEntries(params.entries());
  let slug = relativeSlug;
  let needsReplace = false;
  let aliasedTab = null;

  if (slug === '' && params.has('page')) {
    const legacyPage = params.get('page');
    delete query.page;
    const alias = legacyAliases[legacyPage];
    if (alias) {
      const targetRoute = routes.find((r) => r.id === alias.routeId);
      if (targetRoute) {
        slug = targetRoute.slug;
        aliasedTab = alias.tab ?? null;
        needsReplace = true;
      } else {
        slug = legacyPage;
      }
    } else {
      const matchedById = routes.find((r) => r.id === legacyPage || r.slug === legacyPage);
      if (matchedById) {
        slug = matchedById.slug;
        needsReplace = true;
      } else {
        slug = legacyPage;
      }
    }
  } else if (legacyAliases[slug]) {
    const alias = legacyAliases[slug];
    const targetRoute = routes.find((r) => r.id === alias.routeId);
    if (targetRoute) {
      slug = targetRoute.slug;
      aliasedTab = alias.tab ?? null;
      needsReplace = true;
    }
  }

  const matchedRoute = routes.find((r) => r.slug === slug);
  if (matchedRoute) {
    if (!matchedRoute.roles.includes(role)) {
      return {
        status: 'forbidden',
        route: matchedRoute,
        tab: null,
        query,
        canonicalUrl: `${cleanPathname}${search}`,
        needsReplace: false,
      };
    }

    const allowedTabs = matchedRoute.tabsByRole?.[role] ?? matchedRoute.tabs ?? null;
    let resolvedTab = query.tab || aliasedTab || matchedRoute.defaultTab || null;
    if (allowedTabs && resolvedTab && !allowedTabs.includes(resolvedTab)) {
      resolvedTab = matchedRoute.defaultTab || allowedTabs[0] || null;
      needsReplace = true;
    }
    if (aliasedTab && !query.tab) {
      query.tab = resolvedTab;
    }

    const canonicalQuery = { ...query };
    if (resolvedTab && (query.tab || aliasedTab)) {
      canonicalQuery.tab = resolvedTab;
    } else if (!query.tab) {
      delete canonicalQuery.tab;
    }

    return {
      status: 'ok',
      route: matchedRoute,
      tab: resolvedTab,
      query: canonicalQuery,
      canonicalUrl: buildRouteUrl(basePath, matchedRoute.slug, canonicalQuery),
      needsReplace,
    };
  }

  const forbiddenSet = new Set(forbiddenSlugs);
  if (forbiddenSet.has(slug)) {
    return {
      status: 'forbidden',
      route: null,
      tab: null,
      query,
      canonicalUrl: `${cleanPathname}${search}`,
      needsReplace: false,
    };
  }

  return {
    status: 'not-found',
    route: null,
    tab: null,
    query,
    canonicalUrl: `${cleanPathname}${search}`,
    needsReplace: false,
  };
}
