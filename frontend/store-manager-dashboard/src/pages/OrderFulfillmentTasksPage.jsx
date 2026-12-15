import { useEffect, useImperativeHandle } from 'react';
import { useEcho } from '@laravel/echo-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency as money, formatDate as date } from '../utils/formatters.js';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import Button from '../components/ui/Button.jsx';
import './receipt.css';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import Desk, { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { selectedRecord } from '../../../shared/staff-orders/labels.js';
import Orders from '../../../shared/staff-orders/Orders.jsx';

function ManagerOrders({ user }) {
  const { request } = useStoreManager();
  const { data, isLoading, error, refresh } = useStoreResource('orderFulfillmentTasks');
  const { query } = useDesk();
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
          titleInHeader
          request={request}
          refresh={refresh}
        />
      </Resource>
    </>
  );
}

export default function OrderFulfillmentTasksPage({ navigationOptions: query, onFilterChange, canLeave }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  const warning = preferences.language === 'en'
    ? 'Discard your unsaved changes?'
    : 'لديك تغييرات غير محفوظة. هل تريد تجاهلها؟';
  function confirmLeave() {
    return !document.querySelector('.od [data-edited=true]') || window.confirm(warning);
  }
  useImperativeHandle(canLeave, () => confirmLeave);
  function change(values) {
    if ('open' in values && !confirmLeave()) return;
    onFilterChange(values);
  }
  return (
    <Desk
      query={query}
      variant="D"
      change={change}
      kit={{ products: catalog.data?.products, showToast, Button, money, date }}
    >
      <ManagerOrders user={user} />
    </Desk>
  );
}
