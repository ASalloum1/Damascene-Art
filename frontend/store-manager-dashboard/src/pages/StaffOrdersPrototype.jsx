import { lazy, Suspense } from 'react';
import { useEcho } from '@laravel/echo-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency as money, formatDate as date } from '../utils/formatters.js';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import Button from '../components/ui/Button.jsx';
import './receipt.css';
import tabs from './HubTabs.module.css';
import ordersList from './OnlineOrdersPage.module.css';
import taskList from './OrderFulfillmentTasksPage.module.css';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import Desk, { Resource, State } from '../../../shared/staff-orders/Desk.jsx';
import Orders from '../../../shared/staff-orders/Orders.jsx';

const BranchReturns = lazy(() => import('./BranchReturnsPrototype.jsx'));
const Followups = lazy(() => import('./ReturnFollowupsPrototype.jsx'));
const sections = [
  ['orders', 'الطلبات', 'Orders'],
  ['returns', 'المرتجعات', 'Returns'],
];

function ManagerOrders({ online, user }) {
  const { request } = useStoreManager();
  const { data, isLoading, error, refresh } = useStoreResource(online ? 'orders' : 'orderFulfillmentTasks');
  const key = user.broadcastChannelKey;
  const ready = ensureStaffEcho(key ? user.role + ':' + user.id + ':' + key : null);
  return (
    <>
      {ready && key && (
        <FulfillmentStatusSubscriber broadcastChannelKey={key} useEcho={useEcho} onChange={refresh} />
      )}
      <Resource loading={isLoading} error={error} retry={refresh}>
        <Orders
          records={(online ? data?.orders : data?.tasks) ?? []}
          role={online ? 'online' : 'task'}
          titleInHeader
          request={request}
          refresh={refresh}
        />
      </Resource>
    </>
  );
}

export default function StaffOrdersPrototype({ page, navigationOptions: query, onFilterChange, onNavigate }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  const online = page === 'online-orders';
  const onlineReturns = online && query.tab === 'returns';
  const approvedVariant = online && !onlineReturns ? 'G' : 'D';
  const normalizedQuery = { ...query, variant: approvedVariant };
  return (
    <Desk
      query={normalizedQuery}
      choices={
        page === 'returns' && (query.section || (query.open ? 'parcels' : 'receipt')) !== 'parcels'
          ? []
          : [approvedVariant]
      }
      change={onFilterChange}
      tabs={online ? sections : null}
      kit={{
        products: catalog.data?.products,
        tabs,
        showToast,
        Button,
        money,
        date,
        onNavigate,
        currentList: online ? ordersList : taskList,
      }}
    >
      <Suspense fallback={<State loading />}>
        {page === 'returns' ? (
          <BranchReturns />
        ) : onlineReturns ? (
          <Followups />
        ) : (
          <ManagerOrders online={online} user={user} />
        )}
      </Suspense>
    </Desk>
  );
}
