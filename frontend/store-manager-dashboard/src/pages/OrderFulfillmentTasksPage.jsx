import { useEcho } from '@laravel/echo-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency as money, formatDate as date } from '../utils/formatters.js';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import Button from '../components/ui/Button.jsx';
import './receipt.css';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import Desk, { Resource } from '../../../shared/staff-orders/Desk.jsx';
import Orders from '../../../shared/staff-orders/Orders.jsx';

function ManagerOrders({ user }) {
  const { request } = useStoreManager();
  const { data, isLoading, error, refresh } = useStoreResource('orderFulfillmentTasks');
  const key = user.broadcastChannelKey;
  const ready = ensureStaffEcho(key ? user.role + ':' + user.id + ':' + key : null);
  return (
    <>
      {ready && key && (
        <FulfillmentStatusSubscriber broadcastChannelKey={key} useEcho={useEcho} onChange={refresh} />
      )}
      <Resource loading={isLoading} error={error} retry={refresh}>
        <Orders
          records={data?.tasks ?? []}
          role="task"
          titleInHeader
          request={request}
          refresh={refresh}
        />
      </Resource>
    </>
  );
}

export default function OrderFulfillmentTasksPage({ navigationOptions: query, onFilterChange }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  return (
    <Desk
      query={query}
      variant="D"
      change={onFilterChange}
      kit={{ products: catalog.data?.products, showToast, Button, money, date }}
    >
      <ManagerOrders user={user} />
    </Desk>
  );
}
