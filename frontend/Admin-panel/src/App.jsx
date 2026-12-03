import { lazy, Suspense, useEffect, useState } from 'react';
import AdminLayout from './components/layout/AdminLayout.jsx';
import SessionScreen from './pages/SessionScreen.jsx';
import { AdminProvider } from './context/AdminContext.jsx';
import { useAdmin } from './context/adminContext.js';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { AuthPreferenceControls, AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import { adminStoreHome } from './utils/session.js';

const DashboardPage = lazy(() => import('./pages/admin/Dashboard.jsx'));
const UserManagementPage = lazy(() => import('./pages/admin/UserManagement.jsx'));
const StoresManagementPage = lazy(() => import('./pages/admin/StoresManagement.jsx'));
const ProductsManagementPage = lazy(() => import('./pages/admin/ProductsManagement.jsx'));
const ProductRequestsManagementPage = lazy(() => import('./pages/admin/ProductRequestsManagement.jsx'));
const WarehouseAllowancesPage = lazy(() => import('./pages/admin/WarehouseAllowances.jsx'));
const StockTransfersPage = lazy(() => import('./pages/admin/StockTransfers.jsx'));
const WarehouseFulfillmentPage = lazy(() => import('./pages/admin/WarehouseFulfillment.jsx'));
const OrdersManagementPage = lazy(() => import('./pages/admin/OrdersManagement.jsx'));
const FinancialManagementPage = lazy(() => import('./pages/admin/FinancialManagement.jsx'));
const AnalyticsPage = lazy(() => import('./pages/admin/Analytics.jsx'));
const MessagesPage = lazy(() => import('./pages/admin/Messages.jsx'));
const NotificationsPage = lazy(() => import('./pages/admin/Notifications.jsx'));
const ReviewsManagementPage = lazy(() => import('./pages/admin/ReviewsManagement.jsx'));
const AdminProfilePage = lazy(() => import('./pages/admin/AdminProfile.jsx'));
const CouponsManagementPage = lazy(() => import('./pages/admin/CouponsManagement.jsx'));
const ExpensesVendorsManagementPage = lazy(() => import('./pages/admin/ExpensesVendorsManagement.jsx'));
const BranchSettlementsPage = lazy(() => import('./pages/admin/BranchSettlements.jsx'));
const FinancialReportsPage = lazy(() => import('./pages/admin/FinancialReports.jsx'));
const MarketingScenePage = lazy(() => import('./pages/MarketingScenePage.jsx'));

const PAGES = {
  dashboard: DashboardPage,
  users: UserManagementPage,
  stores: StoresManagementPage,
  products: ProductsManagementPage,
  'product-requests': ProductRequestsManagementPage,
  'warehouse-stock': WarehouseAllowancesPage,
  'stock-transfers': StockTransfersPage,
  'warehouse-fulfillment': WarehouseFulfillmentPage,
  orders: OrdersManagementPage,
  finance: FinancialManagementPage,
  'expenses-vendors': ExpensesVendorsManagementPage,
  'branch-settlements': BranchSettlementsPage,
  'financial-reports': FinancialReportsPage,
  analytics: AnalyticsPage,
  messages: MessagesPage,
  notifications: NotificationsPage,
  reviews: ReviewsManagementPage,
  profile: AdminProfilePage,
  coupons: CouponsManagementPage,
  'marketing-scene': MarketingScenePage,
};

function AdminShell() {
  const initialParams = new URLSearchParams(window.location.search);
  const initialPage = initialParams.get('page');
  const initialConversation = initialParams.get('conversation');
  const initialOrder = initialParams.get('order');
  const initialAllocation = initialParams.get('allocation');
  const [activePage, setActivePage] = useState(() => (initialPage && PAGES[initialPage] ? initialPage : 'dashboard'));
  const [navigationOptions, setNavigationOptions] = useState(() => ({
    tab: initialParams.get('tab') || undefined,
    conversationId: initialConversation && /^\d+$/.test(initialConversation) ? Number(initialConversation) : null,
    orderId: initialOrder && /^\d+$/.test(initialOrder) ? Number(initialOrder) : null,
    allocationId: initialAllocation && /^\d+$/.test(initialAllocation) ? Number(initialAllocation) : null,
    navNonce: 0,
  }));
  const { profile, broadcastChannelKey, logout } = useAdmin();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

  const Page = PAGES[activePage] || DashboardPage;

  function navigateToPage(page, options = {}) {
    setActivePage(page);
    setNavigationOptions({ ...(options || {}), navNonce: Date.now() });
  }

  return (
    <AdminLayout
      activePage={activePage}
      setActivePage={navigateToPage}
      adminName={profile?.full_name || 'المشرف العام'}
      adminId={profile?.id ?? null}
      broadcastChannelKey={broadcastChannelKey}
      onLogout={logout}
    >
      <Suspense fallback={(
        <div role="status" aria-live="polite" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
          {english ? 'Loading page…' : 'جارٍ تحميل الصفحة…'}
        </div>
      )}>
        <Page onNavigate={navigateToPage} navigationOptions={navigationOptions} />
      </Suspense>
    </AdminLayout>
  );
}

// Role guard: the panel mounts only after the server confirms an admin session.
function AdminGate() {
  const { status, retry } = useAdmin();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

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
    return (
      <main className="auth-state auth-theme-surface" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
        <div className="auth-state__card auth-theme-card">
          <AuthPreferenceControls />
          <h1 className="auth-theme-title">{english ? 'You do not have permission to view this page' : 'لا تملك صلاحية الوصول لهذه الصفحة'}</h1>
          {storeHome
            ? <a href={storeHome}>{english ? 'Return to your dashboard' : 'العودة إلى الرئيسية'}</a>
            : <p>{english ? 'Your dashboard is not available here.' : 'لوحة دورك غير متاحة حالياً.'}</p>}
        </div>
      </main>
    );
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

function AppContent() {
  if (import.meta.env.BASE_URL === '/' && window.location.pathname === '/staff/login') {
    return <main><StaffLoginForm standaloneRole="admin" /></main>;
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
