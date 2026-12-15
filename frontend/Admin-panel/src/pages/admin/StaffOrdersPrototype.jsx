import { useCallback, useEffect, useState } from 'react';
import { useEcho } from '@laravel/echo-react';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { formatCurrency as money, formatDate as date } from '../../utils/formatters.js';
import { ensureStaffEcho } from '../../utils/staffEcho.js';
import {
  fetchProducts,
  fetchOrders,
  fetchOrder,
  fetchOrderFulfillmentTasks,
  handoffOrderFulfillmentTask,
  reportOrderFulfillmentShortage,
  sendOrderFulfillmentMessage,
} from '../../api/adminApi.js';
import tabs from './HubTabs.module.css';
import currentList from './WarehouseFulfillment.module.css';
import FulfillmentStatusSubscriber from '../../../../shared/FulfillmentStatusSubscriber.jsx';
import Desk, { Resource } from '../../../../shared/staff-orders/Desk.jsx';
import Orders from '../../../../shared/staff-orders/Orders.jsx';

const sections = [
  ['fulfillment', 'طلبات التجهيز', 'Fulfilment tasks'],
  ['all-orders', 'كل الطلبات', 'All orders'],
];
const actions = {
  handoffFulfillmentTask: handoffOrderFulfillmentTask,
  reportFulfillmentShortage: reportOrderFulfillmentShortage,
  sendFulfillmentMessage: sendOrderFulfillmentMessage,
};
const request = (name, ...args) => actions[name](...args);

function AdminRecords({ all }) {
  const { profile, broadcastChannelKey: key } = useAdmin();
  const ready = ensureStaffEcho(profile?.id && key ? 'admin:' + profile.id + ':' + key : null);
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const load = all ? fetchOrders : fetchOrderFulfillmentTasks;
    load({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRecords((all ? data.orders : data.tasks) ?? []);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('AdminRecords.load', { status: err.status });
        setError(err);
      });
    return () => controller.abort();
  }, [all, version]);
  return (
    <>
      {ready && key && (
        <FulfillmentStatusSubscriber broadcastChannelKey={key} useEcho={useEcho} onChange={refresh} />
      )}
      <Resource loading={!records && !error} error={error} retry={refresh}>
        <Orders records={records || []} role={all ? 'admin' : 'task'} request={request} refresh={refresh} />
      </Resource>
    </>
  );
}

export default function StaffOrdersPrototype({ navigationOptions: query, onFilterChange }) {
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    fetchProducts({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setProducts(data.products);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          console.error('StaffOrdersPrototype.fetchProducts', { status: error.status });
      });
    return () => controller.abort();
  }, []);
  const allOrders = query.tab === 'all-orders';
  const approvedVariant = allOrders ? 'B' : 'D';
  const normalizedQuery = { ...query, variant: approvedVariant };
  return (
    <Desk
      query={normalizedQuery}
      change={onFilterChange}
      choices={[approvedVariant]}
      tabs={sections}
      kit={{ products, Button, money, date, showToast, tabs, currentList, DataTable, getOrder: fetchOrder }}
    >
      <AdminRecords key={query.tab} all={allOrders} />
    </Desk>
  );
}
