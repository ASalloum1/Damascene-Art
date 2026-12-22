import { useEffect } from 'react';
import {
  handoffOrderFulfillmentTask,
  reportOrderFulfillmentShortage,
  sendOrderFulfillmentMessage,
} from '../../api/adminApi.js';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Orders from '../../../../shared/staff-orders/Orders.jsx';

const actions = {
  handoffFulfillmentTask: handoffOrderFulfillmentTask,
  reportFulfillmentShortage: reportOrderFulfillmentShortage,
  sendFulfillmentMessage: sendOrderFulfillmentMessage,
};
const request = (name, ...args) => actions[name](...args);

export default function WarehouseFulfillment({ records, refresh }) {
  const { query, showToast } = useDesk();
  const target = !query.open && query.allocationId && records.find((task) => task.id === query.allocationId)?.id;

  // Notifications and Messages target an allocation. A live reload must not
  // steal focus from the message or shortage field on that same sheet.
  useEffect(() => {
    if (!target) return;
    const sheet = document.querySelector('.dispatch-sheet > .op-main');
    if (!sheet) return;
    sheet.id = `dashboard-allocation-${target}`;
    sheet.tabIndex = -1;
    sheet.dataset.focused = 'true';
    sheet.focus({ preventScroll: true });
    sheet.scrollIntoView({ block: 'nearest' });
    return () => {
      sheet.removeAttribute('id');
      sheet.removeAttribute('tabindex');
      delete sheet.dataset.focused;
    };
  }, [target, query.navNonce]);

  return <Orders records={records} role="task" notify={showToast} request={request} refresh={refresh} />;
}
