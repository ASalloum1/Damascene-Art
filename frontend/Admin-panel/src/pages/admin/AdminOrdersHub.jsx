import { useEffect, useImperativeHandle, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { formatCurrency as money, formatDate as date } from '../../utils/formatters.js';
import { fetchProducts, fetchOrder } from '../../api/adminApi.js';
import tabs from './HubTabs.module.css';
import Desk, { State } from '../../../../shared/staff-orders/Desk.jsx';
import AdminRecords from './OrdersManagement.jsx';

const sections = [
  ['fulfillment', 'طلبات التجهيز', 'Fulfilment tasks'],
  ['all-orders', 'كل الطلبات', 'All orders'],
];

export default function AdminOrdersHub({ navigationOptions: query = {}, onFilterChange, canLeave }) {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const warning = preferences.language === 'en'
    ? 'Discard your unsaved changes?'
    : 'لديك تغييرات غير محفوظة. هل تريد تجاهلها؟';
  useImperativeHandle(canLeave, () => () =>
    !document.querySelector('.od [data-edited=true]') || window.confirm(warning), [warning]);
  const [products, setProducts] = useState([]);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchProducts({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setProducts(data.products);
        setCatalogError(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('AdminOrdersHub.fetchProducts', { status: error.status });
        setCatalogError(true);
      });
    return () => controller.abort();
  }, [catalogVersion]);
  const allOrders = query.tab === 'all-orders';
  const approvedVariant = allOrders ? 'B' : 'D';
  return (
    <Desk
      query={query}
      change={onFilterChange}
      variant={approvedVariant}
      tabs={sections}
      kit={{ products, Button, money, date, showToast, tabs, getOrder: fetchOrder }}
    >
      {catalogError && <State error retry={() => setCatalogVersion((value) => value + 1)} />}
      <AdminRecords key={query.tab} all={allOrders} />
    </Desk>
  );
}
