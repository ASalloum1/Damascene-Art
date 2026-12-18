import { lazy, Suspense } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency as money, formatDate as date } from '../utils/formatters.js';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import tabs from './HubTabs.module.css';
import Desk, { State } from '../../../shared/staff-orders/Desk.jsx';

const OnlineOrdersPage = lazy(() => import('./OnlineOrdersPage.jsx'));
const Followups = lazy(() => import('./ReturnFollowupsPage.jsx'));
const sections = [
  ['orders', 'الطلبات', 'Orders'],
  ['returns', 'المرتجعات', 'Returns'],
];

export default function CustomerOrdersHubPage({ navigationOptions: query, onFilterChange, onNavigate, draftGuard }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  const onlineReturns = query.tab === 'returns';
  return (
    <Desk
      draftGuard={draftGuard}
      query={query}
      variant={onlineReturns ? 'D' : 'G'}
      change={onFilterChange}
      tabs={sections}
      kit={{
        products: catalog.data?.products,
        tabs,
        showToast,
        Button,
        ConfirmModal,
        money,
        date,
        onNavigate,
      }}
    >
      <Suspense fallback={<State loading />}>
        {onlineReturns ? <Followups /> : <OnlineOrdersPage user={user} />}
      </Suspense>
    </Desk>
  );
}
