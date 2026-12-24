import { useCallback, useEffect, useRef, useState } from 'react';
import { useEcho } from '@laravel/echo-react';
import { useAdmin } from '../../context/adminContext.js';
import { ensureStaffEcho } from '../../utils/staffEcho.js';
import { fetchOrders, fetchOrderFulfillmentTasks, updateOrderStatus } from '../../api/adminApi.js';
import FulfillmentStatusSubscriber from '../../../../shared/FulfillmentStatusSubscriber.jsx';
import { Resource, State } from '../../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Orders from '../../../../shared/staff-orders/Orders.jsx';
import WarehouseFulfillment from './WarehouseFulfillment.jsx';

// The shared order window's actions, by the online manager's names. The Admin only records
// «تم التسليم» on a shipped order (#297, FR-014).
const ORDER_ACTIONS = {
  deliverOrder: (orderId) => updateOrderStatus(orderId, 'completed'),
};

function requestOrderAction(action, ...args) {
  const handler = ORDER_ACTIONS[action];
  return handler ? handler(...args) : Promise.reject(new Error(`AdminRecords: unsupported order action ${action}`));
}

export default function AdminRecords({ all }) {
  const { profile, broadcastChannelKey: key } = useAdmin();
  const ready = ensureStaffEcho(profile?.id && key ? 'admin:' + profile.id + ':' + key : null);
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const { query, showToast } = useDesk();
  const orderId = all && (query.open || query.orderId);
  const previousOrder = useRef(orderId);

  // The dialog reads its own snapshot. Refresh the list when returning from it,
  // including when the shell restores a location through browser history.
  useEffect(() => {
    if (previousOrder.current && !orderId) refresh();
    previousOrder.current = orderId;
  }, [orderId, refresh]);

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
      {/* Keep the current sheet and drafts mounted if a background reload fails. */}
      {!all && records && error && <State compact error={error} retry={refresh} />}
      <Resource loading={!records && !error} error={!records && error} retry={refresh}>
        {all ? (
          <Orders records={records} role="admin" request={requestOrderAction} notify={showToast} refresh={refresh} listError={error} />
        ) : (
          <WarehouseFulfillment records={records} refresh={refresh} />
        )}
      </Resource>
    </>
  );
}
