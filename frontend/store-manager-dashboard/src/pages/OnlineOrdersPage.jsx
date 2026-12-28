import { useCallback, useEffect, useRef, useState } from 'react';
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
  const { data, isLoading, error, refresh: refreshList } = useStoreResource('orders');
  const { query, showToast } = useDesk();
  const records = data?.orders ?? [];
  const selected = selectedRecord(records, query, 'online');
  const selectedId = selected?.id;
  const [detail, setDetail] = useState(null);
  const [version, setVersion] = useState(0);
  const focusedRef = useRef(null);
  const key = user.broadcastChannelKey;
  const ready = ensureStaffEcho(key ? user.role + ':' + user.id + ':' + key : null);

  // The list and the opened order are read again together: a row of the list holds only what stands in it.
  const refresh = useCallback(() => {
    refreshList();
    setDetail((shown) => (shown?.error ? null : shown));
    setVersion((current) => current + 1);
  }, [refreshList]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    request('order', selectedId, controller.signal)
      .then(({ order }) => {
        if (!controller.signal.aborted) setDetail({ id: selectedId, order });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('OnlineOrdersPage.loadOrder', { orderId: selectedId, status: err.status });
        setDetail({ id: selectedId, error: err });
      });
    return () => controller.abort();
  }, [request, selectedId, version]);

  // Until a new answer comes, the opened order stays as it was, so the page does not jump.
  const opened = selected && detail?.id === selectedId ? detail : null;
  const targetId = query.allocationId
    ? `dashboard-allocation-${query.allocationId}`
    : query.orderId ? `dashboard-order-${query.orderId}` : null;
  useEffect(() => {
    const focusKey = `${targetId}:${query.navNonce}`;
    if (targetId && focusedRef.current !== focusKey && document.getElementById(targetId)) {
      focusedRef.current = focusKey;
      focusDashboardRecord(targetId);
    }
  }, [targetId, query.navNonce, opened, selected]);

  return (
    <>
      {ready && key && (
        <FulfillmentStatusSubscriber broadcastChannelKey={key} useEcho={useEcho} onChange={refresh} />
      )}
      <Resource loading={isLoading} error={error} retry={refresh}>
        <Orders
          records={opened?.order ? records.map((row) => (row === selected ? opened.order : row)) : records}
          orderError={opened?.error}
          orderLoading={Boolean(selected && !opened)}
          role="online"
          notify={showToast}
          request={request}
          refresh={refresh}
        />
      </Resource>
    </>
  );
}
