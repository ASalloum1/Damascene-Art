import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminLayout from './components/layout/AdminLayout.jsx';
import { useToast } from './components/ui/Toast.jsx';
import SessionScreen from './pages/SessionScreen.jsx';
import { AdminProvider } from './context/AdminContext.jsx';
import { useAdmin } from './context/adminContext.js';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import StaffRouteStatus, { StaffForbiddenPage } from '../../shared/StaffRouteStatus.jsx';
import {
  buildNavigationOptions,
  buildRouteUrl,
  formatDocumentTitle,
  normalizeBasePath,
  notificationLocation,
  parsePositiveIntParam,
  pushRoute,
  replaceRoute,
  resolveStaffRoute,
} from '../../shared/staffRouter.mjs';
import {
  ADMIN_FORBIDDEN_SLUGS,
  ADMIN_LEGACY_ALIASES,
  ADMIN_ROUTES,
} from './constants/navigation.js';
import { adminStoreHome } from './utils/session.js';

const DashboardPage = lazy(() => import('./pages/admin/Dashboard.jsx'));
const UserManagementPage = lazy(() => import('./pages/admin/UserManagement.jsx'));
const StoresManagementPage = lazy(() => import('./pages/admin/StoresManagement.jsx'));
const AdminProductsHub = lazy(() => import('./pages/admin/AdminProductsHub.jsx'));
const AdminOrdersHub = lazy(() => import('./pages/admin/AdminOrdersHub.jsx'));
const DailyLogPage = lazy(() => import('./pages/admin/DailyLog.jsx'));
const ExpensesVendorsManagementPage = lazy(() => import('./pages/admin/ExpensesVendorsManagement.jsx'));
const AdminReportsHub = lazy(() => import('./pages/admin/AdminReportsHub.jsx'));
const TreasuryManagementPage = lazy(() => import('./pages/admin/TreasuryManagement.jsx'));
const MarketingScenePage = lazy(() => import('./pages/MarketingScenePage.jsx'));
const ReviewsManagementPage = lazy(() => import('./pages/admin/ReviewsManagement.jsx'));
const CouponsManagementPage = lazy(() => import('./pages/admin/CouponsManagement.jsx'));
const MessagesPage = lazy(() => import('./pages/admin/Messages.jsx'));
const AdminProfilePage = lazy(() => import('./pages/admin/AdminProfile.jsx'));
const SpecialRequestsPage = lazy(() => import('./pages/admin/SpecialRequests.jsx'));

const PAGES = {
  dashboard: DashboardPage,
  users: UserManagementPage,
  stores: StoresManagementPage,
  products: AdminProductsHub,
  orders: AdminOrdersHub,
  'daily-log': DailyLogPage,
  'expenses-vendors': ExpensesVendorsManagementPage,
  reports: AdminReportsHub,
  'treasury-management': TreasuryManagementPage,
  'marketing-scene': MarketingScenePage,
  reviews: ReviewsManagementPage,
  coupons: CouponsManagementPage,
  messages: MessagesPage,
  profile: AdminProfilePage,
  'special-requests': SpecialRequestsPage,
};

function resolveAdminLocation(pathname, search, basePath) {
  const resolved = resolveStaffRoute({
    pathname,
    search,
    basePath,
    role: 'admin',
    routes: ADMIN_ROUTES,
    forbiddenSlugs: ADMIN_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/store'],
    legacyAliases: ADMIN_LEGACY_ALIASES,
  });
  if (resolved.status === 'ok' && resolved.route.id === 'reports' && resolved.query?.countId && !resolved.query?.tab) {
    const query = { ...resolved.query, tab: 'treasury' };
    return {
      ...resolved,
      tab: 'treasury',
      query,
      canonicalUrl: buildRouteUrl(basePath, resolved.route.slug, query),
      needsReplace: true,
    };
  }
  if (
    resolved.status === 'ok'
    && resolved.route.id === 'orders'
    && !resolved.query?.tab
    && (parsePositiveIntParam(resolved.query?.orderId) ?? parsePositiveIntParam(resolved.query?.order)) !== null
  ) {
    const query = { ...resolved.query, tab: 'all-orders' };
    return {
      ...resolved,
      tab: 'all-orders',
      query,
      canonicalUrl: buildRouteUrl(basePath, resolved.route.slug, query),
      needsReplace: true,
    };
  }
  return resolved;
}

function resolveCurrentAdminRoute(basePath) {
  return resolveAdminLocation(window.location.pathname, window.location.search, basePath);
}

function AdminShell() {
  const { profile, broadcastChannelKey, logout } = useAdmin();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const basePath = useMemo(() => normalizeBasePath(import.meta.env.BASE_URL || '/'), []);
  const [locationTick, setLocationTick] = useState(0);
  const canLeave = useRef(null);

  useEffect(() => {
    document.documentElement.lang = preferences.language;
    document.documentElement.dir = english ? 'ltr' : 'rtl';
    document.body.dataset.authTheme = preferences.theme;
  }, [english, preferences.language, preferences.theme]);

  const routeState = useMemo(() => {
    void locationTick;
    return resolveCurrentAdminRoute(basePath);
  }, [basePath, locationTick]);

  // Normalize legacy ?page= or legacy paths once with replaceState.
  useEffect(() => {
    if (routeState.status === 'ok' && routeState.needsReplace) {
      replaceRoute(routeState.canonicalUrl);
    }
  }, [routeState]);

  useEffect(() => {
    const url = window.location.pathname + window.location.search;
    const index = window.navigation?.currentEntry?.index;
    function handlePopState() {
      // Restoring a cancelled Back/Forward emits another popstate.
      if (url === window.location.pathname + window.location.search) return;
      if (canLeave.current?.() === false) {
        const delta = index - window.navigation?.currentEntry?.index;
        if (delta) window.history.go(delta);
        else pushRoute(url);
        return;
      }
      setLocationTick((tick) => tick + 1);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [routeState]);

  const portalTitle = english ? 'Stores Manager' : 'لوحة مدير المتاجر';
  const pageTitle = routeState.status === 'ok'
    ? (english ? routeState.route.labels.en : routeState.route.labels.ar)
    : routeState.status === 'forbidden'
      ? (english ? 'Access Denied' : 'لا تملك صلاحية الوصول لهذه الصفحة')
      : (english ? 'Page Not Found' : 'الصفحة غير موجودة');

  useEffect(() => {
    document.documentElement.lang = english ? 'en' : 'ar';
    document.documentElement.dir = english ? 'ltr' : 'rtl';
    document.title = formatDocumentTitle(pageTitle, portalTitle, preferences.language);
  }, [english, preferences.language, pageTitle, portalTitle]);

  const navigateToPage = useCallback((pageId, options = {}) => {
    const legacy = ADMIN_LEGACY_ALIASES[pageId];
    const targetId = legacy ? legacy.routeId : pageId;
    const targetRoute = ADMIN_ROUTES.find((item) => item.id === targetId || item.slug === targetId);
    const query = {};
    for (const [key, value] of Object.entries(options || {})) {
      if (key === 'navNonce') continue;
      if (key === 'filters' && value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [filterKey, filterValue] of Object.entries(value)) {
          if (filterValue !== undefined && filterValue !== null && filterValue !== '') {
            query[filterKey] = String(filterValue);
          }
        }
      } else if (value !== undefined && value !== null && value !== '') {
        query[key] = String(value);
      }
    }
    if (legacy?.tab && !query.tab) query.tab = legacy.tab;
    if (
      targetRoute?.id === 'orders'
      && !query.tab
      && (parsePositiveIntParam(query.orderId) ?? parsePositiveIntParam(query.order)) !== null
    ) {
      query.tab = 'all-orders';
    }
    const nextUrl = targetRoute
      ? buildRouteUrl(basePath, targetRoute.slug, query)
      : buildRouteUrl(basePath, String(targetId || ''), query);
    if (canLeave.current?.() === false) return;
    pushRoute(nextUrl);
    setLocationTick((tick) => tick + 1);
  }, [basePath]);

  const replaceQuery = useCallback((nextQuery = {}) => {
    if (routeState.status !== 'ok') return;
    const merged = { ...routeState.query, ...nextQuery };
    for (const key of Object.keys(merged)) {
      if (merged[key] === undefined || merged[key] === null || merged[key] === '') {
        delete merged[key];
      }
    }
    const nextUrl = buildRouteUrl(basePath, routeState.route.slug, merged);
    if (nextUrl !== routeState.canonicalUrl && canLeave.current?.() === false) return;
    replaceRoute(nextUrl);
    setLocationTick((tick) => tick + 1);
  }, [basePath, routeState]);

  const handleTabChange = useCallback((tabId) => {
    replaceQuery({ tab: tabId });
  }, [replaceQuery]);

  // Opens the page a notification names; `false` when no page matches, so the header says so (#243).
  const handleSelectNotification = useCallback((notification) => {
    if (!notification?.link) return true;
    const location = notificationLocation(notification.link, {
      origin: window.location.origin,
      basePath,
      portalPrefix: '/admin',
      role: 'admin',
    });
    const resolved = location ? resolveAdminLocation(location.pathname, location.search, basePath) : null;
    if (resolved?.status !== 'ok') {
      console.error('AdminShell.handleSelectNotification: the link names no page', { notificationId: notification.id });
      return false;
    }
    if (canLeave.current?.() === false) return true;
    pushRoute(resolved.canonicalUrl);
    setLocationTick((tick) => tick + 1);
    return true;
  }, [basePath]);

  const activePageId = routeState.status === 'ok' ? routeState.route.id : null;
  const Page = activePageId ? PAGES[activePageId] : null;
  const navigationOptions = useMemo(
    () => buildNavigationOptions(routeState, locationTick),
    [routeState, locationTick],
  );
  const navigationKey = `${routeState.status}:${routeState.canonicalUrl}`;

  return (
    <AdminLayout
      activePage={activePageId}
      pageTitle={pageTitle}
      setActivePage={navigateToPage}
      query={routeState.query}
      changeQuery={replaceQuery}
      onSelectNotification={handleSelectNotification}
      adminName={profile?.full_name || (english ? 'Stores Manager' : 'مدير المتاجر')}
      adminId={profile?.id ?? null}
      broadcastChannelKey={broadcastChannelKey}
      onLogout={() => canLeave.current?.() === false ? undefined : logout()}
      navigationKey={navigationKey}
    >
      {routeState.status === 'ok' && Page ? (
        <Suspense fallback={(
          <div role="status" aria-live="polite" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
            {english ? 'Loading page...' : 'جارٍ تحميل الصفحة...'}
          </div>
        )}>
          <Page
            canLeave={canLeave}
            onNavigate={navigateToPage}
            navigationOptions={navigationOptions}
            onTabChange={handleTabChange}
            onFilterChange={replaceQuery}
          />
        </Suspense>
      ) : (
        <StaffRouteStatus
          status={routeState.status === 'forbidden' ? 'forbidden' : 'not-found'}
          language={preferences.language}
          onGoHome={() => navigateToPage('dashboard')}
        />
      )}
    </AdminLayout>
  );
}

// Role guard: the panel mounts only after the server confirms an admin session.
function AdminGate() {
  const { status, retry } = useAdmin();

  if (status === 'ready' || status === 'refreshing') {
    const visible = status === 'ready';
    return (
      <>
        <div hidden={!visible} inert={!visible} aria-hidden={!visible}>
          <AdminShell />
        </div>
        {!visible ? <SessionScreen state="checking" onRetry={retry} /> : null}
      </>
    );
  }
  if (status === 'checking' || status === 'unreachable') {
    return <SessionScreen state={status} onRetry={retry} />;
  }
  if (status === 'forbidden') {
    const storeHome = adminStoreHome(window.location, import.meta.env.BASE_URL, import.meta.env.VITE_STANDALONE_STORE_PORT);
    return <StaffForbiddenPage homeHref={storeHome} />;
  }
  return <StaffLoginRedirect />;
}

function StaffLoginRedirect() {
  useEffect(() => {
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.replace(`/staff/login?${new URLSearchParams({ next })}`);
  }, []);
  return <SessionScreen state="checking" />;
}

function StandaloneStaffLogin() {
  const { showToast } = useToast();
  return <main><StaffLoginForm standaloneRole="admin" notify={showToast} /></main>;
}

function AppContent() {
  if (import.meta.env.BASE_URL === '/' && window.location.pathname === '/staff/login') {
    return <StandaloneStaffLogin />;
  }

  return (
    <AdminProvider>
      <AdminGate />
    </AdminProvider>
  );
}

export default function App() {
  return <AuthPreferencesProvider scope="staff"><AppContent /></AuthPreferencesProvider>;
}
