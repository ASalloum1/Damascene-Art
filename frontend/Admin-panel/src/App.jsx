import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminLayout from './components/layout/AdminLayout.jsx';
import ConfirmModal from './components/ui/ConfirmModal.jsx';
import { useToast } from './components/ui/Toast.jsx';
import SessionScreen from './pages/SessionScreen.jsx';
import { AdminProvider } from './context/AdminContext.jsx';
import { useAdmin } from './context/adminContext.js';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import Direction from '../../shared/ui/Direction.jsx';
import StaffSessionHold from '../../shared/StaffSessionHold.jsx';
import UnsavedChangesProvider from '../../shared/UnsavedChangesProvider.jsx';
import StaffRouteStatus, { StaffForbiddenPage } from '../../shared/StaffRouteStatus.jsx';
import {
  buildNavigationOptions,
  buildRouteUrl,
  formatDocumentTitle,
  normalizeBasePath,
  notificationLocation,
  parsePositiveIntParam,
  replaceRoute,
  resolveStaffRoute,
} from '../../shared/staffRouter.mjs';
import useDraftNavigation from '../../shared/staff-orders/useDraftNavigation.js';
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
const CategoriesManagementPage = lazy(() => import('./pages/admin/CategoriesManagement.jsx'));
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
  categories: CategoriesManagementPage,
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

  useEffect(() => {
    document.body.dataset.authTheme = preferences.theme;
  }, [preferences.theme]);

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

  const { draftGuard, revision, navigate, leave } = useDraftNavigation(routeState, setLocationTick);

  const portalTitle = english ? 'Stores Manager' : 'لوحة مدير المتاجر';
  const pageTitle = routeState.status === 'ok'
    ? (english ? routeState.route.labels.en : routeState.route.labels.ar)
    : routeState.status === 'forbidden'
      ? (english ? 'Access Denied' : 'لا تملك صلاحية الوصول لهذه الصفحة')
      : (english ? 'Page Not Found' : 'الصفحة غير موجودة');

  useEffect(() => {
    document.title = formatDocumentTitle(pageTitle, portalTitle);
  }, [pageTitle, portalTitle]);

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
    navigate(nextUrl);
  }, [navigate, basePath]);

  const opened = useRef(null);
  const replaceQuery = useCallback((nextQuery = {}) => {
    if (routeState.status !== 'ok') return;
    const merged = { ...routeState.query, ...nextQuery };
    for (const key of Object.keys(merged)) {
      if (merged[key] === undefined || merged[key] === null || merged[key] === '') {
        delete merged[key];
      }
    }
    const nextUrl = buildRouteUrl(basePath, routeState.route.slug, merged);
    // An order's window is a step of its own, so the browser's Back closes it instead of leaving the page.
    const entry = opened.current;
    if (entry?.from === nextUrl && entry.index === window.history.state?.staffIndex) {
      opened.current = null;
      leave(() => window.history.back());
      return;
    }
    const opens = Boolean(merged.open) && !routeState.query.open;
    const from = window.location.pathname + window.location.search;
    navigate(nextUrl, { replace: !opens });
    if (opens) opened.current = { from, index: window.history.state?.staffIndex };
  }, [navigate, leave, basePath, routeState]);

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
    navigate(resolved.canonicalUrl);
    return true;
  }, [navigate, basePath]);

  const activePageId = routeState.status === 'ok' ? routeState.route.id : null;
  const Page = activePageId ? PAGES[activePageId] : null;
  const navigationOptions = useMemo(
    () => buildNavigationOptions(routeState, locationTick),
    [routeState, locationTick],
  );
  const navigationKey = `${routeState.status}:${routeState.canonicalUrl}`;

  return (
    <UnsavedChangesProvider guard={draftGuard} ConfirmModal={ConfirmModal}>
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
        onLogout={() => leave(logout)}
        navigationKey={navigationKey}
      >
        {routeState.status === 'ok' && Page ? (
          <Suspense fallback={(
            <div role="status" aria-live="polite" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
              {english ? 'Loading page…' : 'جارٍ تحميل الصفحة…'}
            </div>
          )}>
            <Page
              key={revision}
              draftGuard={draftGuard}
              onNavigate={navigateToPage}
              navigationOptions={navigationOptions}
              onTabChange={handleTabChange}
              onFilterChange={replaceQuery}
            />
          </Suspense>
        ) : (
          <StaffRouteStatus
            headingAs="h1"
            status={routeState.status === 'forbidden' ? 'forbidden' : 'not-found'}
            language={preferences.language}
            onGoHome={() => navigateToPage('dashboard')}
          />
        )}
      </AdminLayout>
    </UnsavedChangesProvider>
  );
}

// Role guard: the panel mounts only after the server confirms an admin session.
function AdminGate() {
  const { status, retry } = useAdmin();

  if (status === 'ready' || status === 'refreshing' || status === 'interrupted') {
    const screen = <SessionScreen state={status === 'interrupted' ? 'unreachable' : 'checking'} onRetry={retry} />;
    return <StaffSessionHold held={status !== 'ready'} screen={screen}><AdminShell /></StaffSessionHold>;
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
  return <AuthPreferencesProvider scope="staff"><Direction><AppContent /></Direction></AuthPreferencesProvider>;
}
