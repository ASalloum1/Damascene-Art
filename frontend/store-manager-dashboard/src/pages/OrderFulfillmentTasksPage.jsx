import { useEffect } from 'react';
import { useEcho } from '@laravel/echo-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency as money, formatDate as date } from '../utils/formatters.js';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import Button from '../components/ui/Button.jsx';
import ProductsFailure from '../components/ProductsFailure.jsx';
import './receipt.css';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import Desk, { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { selectedRecord } from '../../../shared/staff-orders/labels.js';
import Orders from '../../../shared/staff-orders/Orders.jsx';

function ManagerOrders({ user }) {
  const { request } = useStoreManager();
  const { data, isLoading, error, refresh } = useStoreResource('orderFulfillmentTasks');
  const { query, showToast } = useDesk();
  const tasks = data?.tasks ?? [];
  const target = !query.open && !isLoading && !error && selectedRecord(tasks, query, 'task')?.id;
  useEffect(() => {
    if (!target) return;
    const sheet = document.querySelector('.dispatch-sheet > .op-main');
    if (!sheet) return;
    sheet.id = `dashboard-allocation-${target}`;
    sheet.tabIndex = -1;
    focusDashboardRecord(sheet.id);
    return () => {
      sheet.removeAttribute('id');
      sheet.removeAttribute('tabindex');
    };
  }, [target, query.navNonce]);
  const key = user.broadcastChannelKey;
  const ready = ensureStaffEcho(key ? user.role + ':' + user.id + ':' + key : null);
  return (
    <>
      {ready && key && (
        <FulfillmentStatusSubscriber broadcastChannelKey={key} useEcho={useEcho} onChange={refresh} />
      )}
      <Resource loading={isLoading} error={error} retry={refresh}>
        <Orders
          records={tasks}
          role="task"
          notify={showToast}
          titleInHeader
          request={request}
          refresh={refresh}
        />
      </Resource>
    </>
  );
}

export default function OrderFulfillmentTasksPage({ navigationOptions: query, onFilterChange, draftGuard }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  return (
    <Desk
      draftGuard={draftGuard}
      query={query}
      variant="D"
      change={onFilterChange}
      kit={{ products: catalog.data?.products, showToast, Button, money, date, shortageFirst: true }}
    >
      <ProductsFailure catalog={catalog} />
      <ManagerOrders user={user} />
    </Desk>
  );
}
