import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEchoNotification } from '@laravel/echo-react';
import { ToastProvider } from './components/ui/Toast.jsx';
import { useToast } from './components/ui/toastContext.js';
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
import { fetchInternalConversations, fetchSupportConversations } from '../../shared/internalMessagingApi.mjs';
import { ensureStaffEcho } from './utils/staffEcho.js';
import { useStaffNotifications } from '../../shared/useStaffNotifications.js';
import StaffRouteStatus from '../../shared/StaffRouteStatus.jsx';
import StaffPrototype, { BaselineSwitcher } from '../../shared/staffPrototype/StaffPrototype.jsx';
import { BASELINE, previewRoutes, previewUrl, prototypeShell, staffVariant } from '../../shared/staffPrototype/routes.mjs';
import { Icon } from './components/SvgIcons.jsx';
import { formatNumber } from './utils/formatters.js';
import {
  buildNavigationOptions,
  buildRouteUrl,
  formatDocumentTitle,
  normalizeBasePath,
  notificationLocation,
  pushRoute,
  replaceRoute,
  resolveStaffRoute,
} from '../../shared/staffRouter.mjs';
import styles from './App.module.css';

function StaffNotificationSubscriber({ userId, broadcastChannelKey, onNotify }) {
  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  useEchoNotification(
    `App.Models.User.${userId}.${broadcastChannelKey}`,
    () => {
      onNotifyRef.current();
    },
    [],
    [userId, broadcastChannelKey],
  );

  return null;
}

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const ProductsHubPage = lazy(() => import('./pages/ProductsHubPage.jsx'));
const PosSalesPage = lazy(() => import('./pages/PosSalesPage.jsx'));
const EmployeePhoneScannerPage = lazy(() => import('./pages/EmployeePhoneScannerPage.jsx'));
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
    routes: previewRoutes(STORE_ROUTES),
    forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
    foreignPrefixes: ['/admin'],
    legacyAliases: getStoreLegacyAliases(isOnlineManager),
  });
}

function Dashboard() {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const { request, logout } = useStoreManager();
  const english = preferences.language === 'en';
  const role = user?.role || 'store-manager';
  const isOnlineManager = role === 'online-manager';
  const basePath = useMemo(() => normalizeBasePath(import.meta.env.BASE_URL || '/'), []);
  const navigationItems = isOnlineManager ? onlineManagerMenuItems : menuItems;
  const [locationTick, setLocationTick] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [messagesUnreadCount, setMessagesUnreadCount] = useState(0);
  const echoReady = ensureStaffEcho(
    user?.id && user?.broadcastChannelKey ? `${role}:${user.id}:${user.broadcastChannelKey}` : null,
  );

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
    document.body.dataset.authTheme = preferences.theme;
    document.title = formatDocumentTitle(pageTitle, portalTitle, preferences.language);
  }, [english, preferences.language, preferences.theme, pageTitle, portalTitle]);

  const navigateToPage = useCallback((pageId, options = {}) => {
    const legacy = getStoreLegacyAliases(isOnlineManager)[pageId];
    const targetId = legacy ? legacy.routeId : pageId;
    const targetRoute = STORE_ROUTES.find((item) => item.id === targetId || item.slug === targetId);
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
    const nextUrl = targetRoute
      ? buildRouteUrl(basePath, targetRoute.slug, query)
      : buildRouteUrl(basePath, String(targetId || ''), query);
    pushRoute(previewUrl(nextUrl));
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

  const loadNotifications = useCallback((signal) => request('notifications', signal), [request]);
  const markNotificationRead = useCallback((id) => request('markNotificationRead', id), [request]);
  const markAllNotificationsRead = useCallback(() => request('markAllNotificationsRead'), [request]);
  const { showToast } = useToast();
  const reportReadFailure = useCallback((message) => showToast({ message, type: 'error' }), [showToast]);

  const {
    notifications,
    unreadCount,
    loading: notificationsLoading,
    error: notificationsError,
    refresh: refreshNotifications,
    markRead: handleMarkNotificationRead,
    markAllRead: handleMarkAllNotificationsRead,
  } = useStaffNotifications({
    english,
    logContext: 'Dashboard',
    loadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    onReadFailed: reportReadFailure,
  });

  const refreshMessagesUnread = useCallback(async (signal) => {
    try {
      const [internalRes, supportRes] = await Promise.all([
        fetchInternalConversations({ signal }),
        isOnlineManager
          ? fetchSupportConversations({ signal }).catch(() => ({ total_unread_count: 0 }))
          : Promise.resolve({ total_unread_count: 0 }),
      ]);
      if (!signal?.aborted) {
        setMessagesUnreadCount(
          Number(internalRes?.total_unread_count ?? 0) + Number(supportRes?.total_unread_count ?? 0),
        );
      }
    } catch (error) {
      if (!signal?.aborted) {
        console.error('Dashboard.refreshMessagesUnread: failed to load unread messages count', { status: error?.status, message: error?.message });
      }
    }
  }, [isOnlineManager]);

  const handleRealtimeNotification = useCallback(() => {
    void refreshNotifications();
    void refreshMessagesUnread();
    window.dispatchEvent(new Event('internal-messages-refresh'));
    if (isOnlineManager) {
      window.dispatchEvent(new Event('support-messages-refresh'));
    }
  }, [isOnlineManager, refreshNotifications, refreshMessagesUnread]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchInternalConversations({ signal: controller.signal }),
      isOnlineManager
        ? fetchSupportConversations({ signal: controller.signal }).catch(() => ({ total_unread_count: 0 }))
        : Promise.resolve({ total_unread_count: 0 }),
    ])
      .then(([internalRes, supportRes]) => {
        if (!controller.signal.aborted) {
          setMessagesUnreadCount(
            Number(internalRes?.total_unread_count ?? 0) + Number(supportRes?.total_unread_count ?? 0),
          );
        }
      })
      .catch(() => {});
    const handleUnreadUpdate = (event) => {
      if (typeof event?.detail?.total === 'number') {
        setMessagesUnreadCount(event.detail.total);
      } else {
        void refreshMessagesUnread();
      }
    };
    window.addEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    return () => {
      controller.abort();
      window.removeEventListener('internal-messages-unread-updated', handleUnreadUpdate);
    };
  }, [isOnlineManager, refreshMessagesUnread]);

  // Opens the page a notification names; `false` when no page matches, so the header says so (#243).
  const handleSelectNotification = useCallback((notification) => {
    if (!notification?.link) return true;
    const location = notificationLocation(notification.link, {
      origin: window.location.origin,
      basePath,
      portalPrefix: '/store',
      role,
    });
    let resolved = null;
    if (location) {
      const searchParams = new URLSearchParams(location.search);
      if (searchParams.has('countId') && !searchParams.has('tab')) {
        searchParams.set('tab', 'treasury');
      }
      const normalizedSearch = searchParams.toString() ? `?${searchParams.toString()}` : '';
      resolved = resolveStaffRoute({
        pathname: location.pathname,
        search: normalizedSearch,
        basePath,
        role,
        routes: STORE_ROUTES,
        forbiddenSlugs: STORE_FORBIDDEN_SLUGS,
        foreignPrefixes: ['/admin'],
        legacyAliases: getStoreLegacyAliases(isOnlineManager),
      });
    }
    if (resolved?.status !== 'ok') {
      console.error('Dashboard.handleSelectNotification: the link names no page', { notificationId: notification.id });
      return false;
    }
    pushRoute(previewUrl(resolved.canonicalUrl));
    setLocationTick((tick) => tick + 1);
    return true;
  }, [basePath, role, isOnlineManager]);

  const activePageId = routeState.status === 'ok' ? routeState.route.id : null;
  const activeNavItem = navigationItems.find((item) => item.id === activePageId);
  const ActivePage = activePageId ? PAGES[activePageId] : null;

  const navigationOptions = useMemo(
    () => buildNavigationOptions(routeState, locationTick),
    [routeState, locationTick],
  );

  const navigationKey = `${routeState.status}:${routeState.canonicalUrl}`;

  const variant = prototypeShell();
  const baseline = staffVariant() === BASELINE;
  const page = routeState.status === 'ok' && ActivePage ? (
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
  );

  return (
    <div
      className={styles.layout}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      data-staff-theme={preferences.theme}
    >
      {echoReady && user?.id && user?.broadcastChannelKey ? (
        <StaffNotificationSubscriber
          userId={user.id}
          broadcastChannelKey={user.broadcastChannelKey}
          onNotify={handleRealtimeNotification}
        />
      ) : null}
      {import.meta.env.DEV && variant ? (
        <StaffPrototype
          query={routeState.query}
          changeQuery={replaceQuery}
          variant={variant}
          active={activePageId}
          title={pageTitle}
          navigate={navigateToPage}
          navigationKey={navigationKey}
          items={navigationItems}
          MenuIcon={Icon}
          badges={{ messages: messagesUnreadCount }}
          identity={{ role, name: user?.fullName, store: user?.storeName }}
          logout={logout}
          formatNumber={formatNumber}
          showToast={showToast}
          feed={{
            notifications, unreadCount, loading: notificationsLoading, error: notificationsError,
            refresh: refreshNotifications, markRead: handleMarkNotificationRead,
            markAllRead: handleMarkAllNotificationsRead, select: handleSelectNotification,
          }}
          contentClass={styles.content}
        >
          {page}
        </StaffPrototype>
      ) : (
        <>
          <Sidebar
            activePage={activePageId}
            onNavigate={navigateToPage}
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
            mobileOpen={mobileOpen}
            onMobileClose={() => setMobileOpen(false)}
            badgeCounts={{ messages: messagesUnreadCount }}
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
              {page}
            </main>
          </div>
          {import.meta.env.DEV && baseline ? <BaselineSwitcher /> : null}
        </>
      )}
    </div>
  );
}

export default function App() {
  const phonePath = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/phone-scanner`;
  return (
    <AuthPreferencesProvider scope="staff">
      {window.location.pathname === phonePath ? (
        <Suspense fallback={null}><EmployeePhoneScannerPage /></Suspense>
      ) : import.meta.env.BASE_URL === '/' && window.location.pathname === '/staff/login' ? (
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
