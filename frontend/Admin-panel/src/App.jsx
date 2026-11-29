import { useEffect, useState } from 'react';
import AdminLayout from './components/layout/AdminLayout.jsx';
import DashboardPage from './pages/admin/Dashboard.jsx';
import UserManagementPage from './pages/admin/UserManagement.jsx';
import StoresManagementPage from './pages/admin/StoresManagement.jsx';
import ProductsManagementPage from './pages/admin/ProductsManagement.jsx';
import ProductRequestsManagementPage from './pages/admin/ProductRequestsManagement.jsx';
import WarehouseAllowancesPage from './pages/admin/WarehouseAllowances.jsx';
import StockTransfersPage from './pages/admin/StockTransfers.jsx';
import WarehouseFulfillmentPage from './pages/admin/WarehouseFulfillment.jsx';
import OrdersManagementPage from './pages/admin/OrdersManagement.jsx';
import FinancialManagementPage from './pages/admin/FinancialManagement.jsx';
import AnalyticsPage from './pages/admin/Analytics.jsx';
import MessagesPage from './pages/admin/Messages.jsx';
import NotificationsPage from './pages/admin/Notifications.jsx';
import ReviewsManagementPage from './pages/admin/ReviewsManagement.jsx';
import AdminProfilePage from './pages/admin/AdminProfile.jsx';
import CouponsManagementPage from './pages/admin/CouponsManagement.jsx';
import ExpensesVendorsManagementPage from './pages/admin/ExpensesVendorsManagement.jsx';
import BranchSettlementsPage from './pages/admin/BranchSettlements.jsx';
import FinancialReportsPage from './pages/admin/FinancialReports.jsx';
import MarketingScenePage from './pages/MarketingScenePage.jsx';
import SessionScreen from './pages/SessionScreen.jsx';
import { AdminProvider } from './context/AdminContext.jsx';
import { useAdmin } from './context/adminContext.js';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import { staffHome } from '../../shared/staffNavigation.mjs';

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
  const [activePage, setActivePage] = useState('dashboard');
  const [navigationOptions, setNavigationOptions] = useState({});
  const { profile, logout } = useAdmin();

  const Page = PAGES[activePage] || DashboardPage;

  function navigateToPage(page, options = {}) {
    setActivePage(page);
    setNavigationOptions(options || {});
  }

  return (
    <AdminLayout
      activePage={activePage}
      setActivePage={navigateToPage}
      adminName={profile?.full_name || 'المشرف العام'}
      onLogout={logout}
    >
      <Page onNavigate={navigateToPage} navigationOptions={navigationOptions} />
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
  if (status === 'forbidden') return <main><h1>لا تملك صلاحية الوصول لهذه الصفحة</h1>{!import.meta.env.VITE_STANDALONE_STORE_PORT ? <p>لوحة دورك غير متاحة حالياً.</p> : <a href={staffHome('store-manager', window.location, { store: import.meta.env.VITE_STANDALONE_STORE_PORT })}>العودة إلى الرئيسية</a>}</main>;
  return <StaffLoginRedirect />;
}

function StaffLoginRedirect() {
  useEffect(() => {
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.replace(`/staff/login?${new URLSearchParams({ next })}`);
  }, []);
  return <SessionScreen state="checking" />;
}

export default function App() {
  if (import.meta.env.BASE_URL === '/' && window.location.pathname === '/staff/login') {
    return <main><StaffLoginForm standaloneRole="admin" /></main>;
  }

  return (
    <AdminProvider>
      <AdminGate />
    </AdminProvider>
  );
}
