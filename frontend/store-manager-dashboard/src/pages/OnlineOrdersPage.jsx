import { useEffect, useRef, useState } from 'react';
import { useEcho } from '@laravel/echo-react';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import Orders from '../../../shared/staff-orders/Orders.jsx';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { selectedRecord } from '../../../shared/staff-orders/labels.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';

export default function OnlineOrdersPage({ user }) {
  const { request } = useStoreManager();
  const { data, isLoading, error, refresh } = useStoreResource('orders');
  const { query, showToast } = useDesk();
  const records = data?.orders ?? [];
  const selected = selectedRecord(records, query, 'online');
  const [detail, setDetail] = useState(null);
  const focusedRef = useRef(null);
  const key = user.broadcastChannelKey;
  const ready = ensureStaffEcho(key ? user.role + ':' + user.id + ':' + key : null);

  // The list includes allocations. Only overlay a detail response on the exact
  // row it refreshed, never on a newer list from a live fulfilment event.
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    request('order', selected.id, controller.signal)
      .then(({ order }) => {
        if (!controller.signal.aborted) setDetail({ selected, order });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('OnlineOrdersPage.loadOrder', { orderId: selected.id, status: err.status });
        setDetail({ selected, error: err });
      });
    return () => controller.abort();
  }, [request, selected]);

  const current = selected && detail?.selected === selected ? detail : null;
  // Until the new answer comes, the journey of the same order stays as it was, so the page does not jump.
  const journey = selected && detail?.order?.id === selected.id ? detail.order.journey : undefined;
  const targetId = query.allocationId
    ? `dashboard-allocation-${query.allocationId}`
    : query.orderId ? `dashboard-order-${query.orderId}` : null;
  useEffect(() => {
    const focusKey = `${targetId}:${query.navNonce}`;
    if (targetId && focusedRef.current !== focusKey && document.getElementById(targetId)) {
      focusedRef.current = focusKey;
      focusDashboardRecord(targetId);
    }
  }, [targetId, query.navNonce, current, selected]);

  return (
    <>
      {ready && key && (
        <FulfillmentStatusSubscriber broadcastChannelKey={key} useEcho={useEcho} onChange={refresh} />
      )}
      <Resource loading={isLoading} error={error} retry={refresh}>
        <Orders
          records={selected ? records.map((row) => row === selected ? current?.order ?? { ...row, journey } : row) : records}
          orderError={current?.error}
          role="online"
          notify={showToast}
          titleInHeader
          request={request}
          refresh={refresh}
        />
      </Resource>
    </>
  );
}
