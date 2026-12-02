import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ToastProvider } from './components/ui/Toast.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { StoreManagerProvider, useStoreManager } from './context/StoreManagerContext.jsx';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import {
  getStoreLegacyAliases,
  menuItems,
  onlineManagerMenuItems,
  STORE_FORBIDDEN_SLUGS,
  STORE_ROUTES,
} from './data/menuData.js';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import StaffRouteStatus from '../../shared/StaffRouteStatus.jsx';
import {
  buildRouteUrl,
  formatDocumentTitle,
  normalizeBasePath,
  pushRoute,
  replaceRoute,
  resolveStaffRoute,
} from '../../shared/staffRouter.mjs';
import styles from './App.module.css';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const ProductsHubPage = lazy(() => import('./pages/ProductsHubPage.jsx'));
const PosSalesPage = lazy(() => import('./pages/PosSalesPage.jsx'));
const ReturnsPage = lazy(() => import('./pages/ReturnsPage.jsx'));
const OrderFulfillmentTasksPage = lazy(() => import('./pages/OrderFulfillmentTasksPage.jsx'));
const CustomerOrdersHubPage = lazy(() => import('./pages/CustomerOrdersHubPage.jsx'));
const DailyLogPage = lazy(() => import('./pages/DailyLogPage.jsx'));
const ExpensesVendorsPage = lazy(() => import('./pages/ExpensesVendorsPage.jsx'));
const ReportsHubPage = lazy(() => import('./pages/ReportsHubPage.jsx'));
const MarketingScenePage = lazy(() => import('./pages/MarketingScenePage.jsx'));
const ReviewsPage = lazy(() => import('./pages/ReviewsPage.jsx'));
const CouponsPage = lazy(() => import('./pages/CouponsPage.jsx'));
const MessagesPage = lazy(() => import('./pages/MessagesPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const OnlineManagerProfilePage = lazy(() => import('./pages/OnlineManagerProfilePage.jsx'));

const PAGES = {
  dashboard: DashboardPage,
  products: ProductsHubPage,
  'order-fulfillment-tasks': OrderFulfillmentTasksPage,
  pos: PosSalesPage,
  returns: ReturnsPage,
  'online-orders': CustomerOrdersHubPage,
  'daily-log': DailyLogPage,
  'expenses-vendors': ExpensesVendorsPage,
  reports: ReportsHubPage,
  'marketing-scene': MarketingScenePage,
  reviews: ReviewsPage,
  coupons: CouponsPage,
  messages: MessagesPage,
  profile: ProfilePage,
};

function resolveCurrentLocation(basePath, role, isOnlineManager) {
  return resolveStaffRoute({
    pathname: window.location.pathname,
    search: window.location.search,
    basePath,
    role,
    routes: STORE_ROUTES,
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
    legacyAliases: getStoreLegacyAliases(isOnlineManager),
  });
}

function Dashboard() {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const { request } = useStoreManager();
  const english = preferences.language === 'en';
  const role = user?.role || 'store-manager';
  const isOnlineManager = role === 'online-manager';
  const basePath = useMemo(() => normalizeBasePath(import.meta.env.BASE_URL || '/'), []);
  const navigationItems = isOnlineManager ? onlineManagerMenuItems : menuItems;

  const [locationTick, setLocationTick] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');

  const routeState = useMemo(() => {
    void locationTick;
    return resolveCurrentLocation(basePath, role, isOnlineManager);
  }, [basePath, role, isOnlineManager, locationTick]);

  // Normalize legacy ?page=... or invalid tab query params once with replaceState.
  useEffect(() => {
    if (routeState.status === 'ok' && routeState.needsReplace) {
      replaceRoute(routeState.canonicalUrl);
    }
  }, [routeState]);

  // Subscribe to browser Back/Forward navigation.
  useEffect(() => {
    function handlePopState() {
      setMobileOpen(false);
      setLocationTick((tick) => tick + 1);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync document language, direction, and title on every route/preference change.
  const portalTitle = isOnlineManager
    ? (english ? 'Online Store Dashboard' : 'لوحة الأونلاين')
    : (english ? 'Branch Dashboard' : 'لوحة الفرع');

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
    const legacy = getStoreLegacyAliases(isOnlineManager)[pageId];
    const targetId = legacy ? legacy.routeId : pageId;
    const targetRoute = STORE_ROUTES.find((item) => item.id === targetId || item.slug === targetId);
    const query = {};
    for (const [key, value] of Object.entries(options || {})) {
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
    const nextUrl = targetRoute
      ? buildRouteUrl(basePath, targetRoute.slug, query)
      : buildRouteUrl(basePath, String(targetId || ''), query);
    pushRoute(nextUrl);
    setMobileOpen(false);
    setLocationTick((tick) => tick + 1);
  }, [basePath, isOnlineManager]);

  const replaceQuery = useCallback((nextQuery = {}) => {
    if (routeState.status !== 'ok') return;
    const merged = { ...routeState.query, ...nextQuery };
    for (const key of Object.keys(merged)) {
      if (merged[key] === undefined || merged[key] === null || merged[key] === '') {
        delete merged[key];
      }
    }
    const nextUrl = buildRouteUrl(basePath, routeState.route.slug, merged);
    replaceRoute(nextUrl);
    setLocationTick((tick) => tick + 1);
  }, [basePath, routeState]);

  const handleTabChange = useCallback((tabId) => {
    replaceQuery({ tab: tabId });
  }, [replaceQuery]);

  const refreshNotifications = useCallback(async (signal) => {
    setNotificationsLoading(true);
    setNotificationsError('');
    try {
      const result = await request('notifications', signal);
      if (!signal?.aborted) {
        setNotifications(result?.notifications ?? []);
        setNotificationsError('');
      }
    } catch (error) {
      if (!signal?.aborted) {
        setNotificationsError(
          english ? 'Could not load notifications.' : 'تعذّر تحميل الإشعارات.',
        );
        console.error('Dashboard.refreshNotifications: failed to load notifications', {
          status: error?.status,
          message: error?.message,
        });
      }
    } finally {
      if (!signal?.aborted) setNotificationsLoading(false);
    }
  }, [english, request]);

  useEffect(() => {
    const controller = new AbortController();
    refreshNotifications(controller.signal);
    const onUpdated = () => refreshNotifications();
    window.addEventListener('system-notifications-updated', onUpdated);
    return () => {
      controller.abort();
      window.removeEventListener('system-notifications-updated', onUpdated);
    };
  }, [refreshNotifications]);

  const handleMarkNotificationRead = useCallback(async (notificationId) => {
    try {
      await request('markNotificationRead', notificationId);
      setNotifications((current) => current.map((n) => (n.id === notificationId ? { ...n, read: true } : n)));
    } catch (error) {
      console.error('Dashboard.handleMarkNotificationRead: failed', { notificationId, status: error?.status });
    }
  }, [request]);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    try {
      await request('markAllNotificationsRead');
      setNotifications((current) => current.map((n) => ({ ...n, read: true })));
    } catch (error) {
      console.error('Dashboard.handleMarkAllNotificationsRead: failed', { status: error?.status });
    }
  }, [request]);

  const handleSelectNotification = useCallback((notification) => {
    if (!notification?.link) return;
    try {
      const parsed = new URL(notification.link, window.location.origin);
      let pathname = parsed.pathname;
      if (basePath === '/' && (pathname === '/store' || pathname.startsWith('/store/'))) {
        pathname = pathname.slice('/store'.length) || '/';
      }
      const searchParams = new URLSearchParams(parsed.search);
      if (searchParams.has('countId') && !searchParams.has('tab')) {
        searchParams.set('tab', 'treasury');
      }
      const normalizedSearch = searchParams.toString() ? `?${searchParams.toString()}` : '';
      const resolved = resolveStaffRoute({
        pathname,
        search: normalizedSearch,
        basePath,
        role,
        routes: STORE_ROUTES,
        forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
        foreignPrefixes: ['/admin'],
        legacyAliases: getStoreLegacyAliases(isOnlineManager),
      });
      if (resolved.status === 'ok') {
        pushRoute(resolved.canonicalUrl);
        setLocationTick((tick) => tick + 1);
      }
    } catch {
      // Ignore malformed notification link.
    }
  }, [basePath, role, isOnlineManager]);

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.read).length,
    [notifications],
  );

  const activePageId = routeState.status === 'ok' ? routeState.route.id : null;
  const activeNavItem = navigationItems.find((item) => item.id === activePageId);
  const ActivePage = activePageId
    ? (isOnlineManager && activePageId === 'profile' ? OnlineManagerProfilePage : PAGES[activePageId])
    : null;

  const navigationOptions = useMemo(() => ({
    ...(routeState.query || {}),
    ...(routeState.tab ? { tab: routeState.tab } : {}),
  }), [routeState]);

  const navigationKey = `${routeState.status}:${routeState.canonicalUrl}`;

  return (
    <div
      className={styles.layout}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      data-staff-theme={preferences.theme}
    >
      <Sidebar
        activePage={activePageId}
        onNavigate={navigateToPage}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        items={navigationItems}
        subtitle={portalTitle}
      />
      <div className={styles.body}>
        <Header
          pageTitle={pageTitle}
          pageIcon={activeNavItem?.icon}
          onNavigate={navigateToPage}
          onMobileMenuOpen={() => setMobileOpen(true)}
          notifications={notifications}
          notificationCount={unreadCount}
          notificationsLoading={notificationsLoading}
          notificationsError={notificationsError}
          onOpenNotifications={() => refreshNotifications()}
          onRetryNotifications={() => refreshNotifications()}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onSelectNotification={handleSelectNotification}
          navigationKey={navigationKey}
        />
        <main id="main-content" className={styles.content} aria-label={english ? 'Page content' : 'محتوى الصفحة'}>
          {routeState.status === 'ok' && ActivePage ? (
            <div key={activePageId} className={styles.pageWrapper}>
              <Suspense fallback={<div className={styles.pageLoading} role="status">{english ? 'Loading page...' : 'جارٍ تحميل الصفحة...'}</div>}>
                <ActivePage
                  onNavigate={navigateToPage}
                  navigationOptions={navigationOptions}
                  onTabChange={handleTabChange}
                  onFilterChange={replaceQuery}
                />
              </Suspense>
            </div>
          ) : (
            <StaffRouteStatus
              status={routeState.status === 'forbidden' ? 'forbidden' : 'not-found'}
              language={preferences.language}
              onGoHome={() => navigateToPage('dashboard')}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthPreferencesProvider scope="staff">
      {import.meta.env.BASE_URL === '/' && window.location.pathname === '/staff/login' ? (
        <StaffLoginForm standaloneRole="store" />
      ) : (
        <AuthProvider>
          <StoreManagerProvider>
            <ToastProvider>
              <Dashboard />
            </ToastProvider>
          </StoreManagerProvider>
        </AuthProvider>
      )}
    </AuthPreferencesProvider>
  );
}
