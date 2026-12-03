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

export function formatDocumentTitle(pageTitle, portalTitle, language = 'ar') {
  const brand = language === 'en' ? 'Damascene Art' : 'فن دمشقي';
  return `${pageTitle} | ${portalTitle} — ${brand}`;
}

export function parsePositiveIntParam(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function buildNavigationOptions(routeState, navNonce = 0) {
  const query = { ...(routeState?.query || {}) };
  const conversationId = parsePositiveIntParam(query.conversationId) ?? parsePositiveIntParam(query.conversation);
  const orderId = parsePositiveIntParam(query.orderId) ?? parsePositiveIntParam(query.order);
  const allocationId = parsePositiveIntParam(query.allocationId) ?? parsePositiveIntParam(query.allocation);

  delete query.conversationId;
  delete query.orderId;
  delete query.allocationId;
  delete query.navNonce;

  return {
    ...query,
    ...(routeState?.tab ? { tab: routeState.tab } : {}),
    ...(conversationId !== null ? { conversationId } : {}),
    ...(orderId !== null ? { orderId } : {}),
    ...(allocationId !== null ? { allocationId } : {}),
    navNonce,
  };
}

export function pushRoute(url) {
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === url) return;
  window.history.pushState({ staffRoute: url }, '', url);
}

export function replaceRoute(url) {
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === url) return;
  window.history.replaceState({ staffRoute: url }, '', url);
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
