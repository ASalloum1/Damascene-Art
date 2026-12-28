import { useEffect, useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { formatCurrency as money, formatDate as date } from '../../utils/formatters.js';
import { fetchProducts, fetchOrder } from '../../api/adminApi.js';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import Desk from '../../../../shared/staff-orders/Desk.jsx';
import AdminRecords from './OrdersManagement.jsx';

const sections = [
  ['fulfillment', 'طلبات التجهيز', 'Fulfillment tasks'],
  ['all-orders', 'كل الطلبات', 'All orders'],
];

export default function AdminOrdersHub({ navigationOptions: query = {}, onNavigate, onFilterChange, draftGuard }) {
  const { showToast } = useToast();
  const { preferences: { language } } = useAuthPreferences();
  const [products, setProducts] = useState([]);
  const [catalogError, setCatalogError] = useState(null);
  const [catalogVersion, setCatalogVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchProducts({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setProducts(data.products);
        setCatalogError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('AdminOrdersHub.fetchProducts', { status: error.status });
        setCatalogError(error);
      });
    return () => controller.abort();
  }, [catalogVersion]);
  const allOrders = query.tab === 'all-orders';
  const approvedVariant = allOrders ? 'B' : 'D';
  return (
    <Desk
      draftGuard={draftGuard}
      query={query}
      change={onFilterChange}
      variant={approvedVariant}
      tabs={sections}
      kit={{ products, Button, money, date, showToast, getOrder: fetchOrder, onNavigate }}
    >
      {catalogError ? (
        <LoadFailure
          compact
          title={language === 'en' ? 'Could not load the products' : 'تعذّر تحميل المنتجات'}
          cause={apiErrorMessage(catalogError, { lang: language })}
          onRetry={() => setCatalogVersion((value) => value + 1)}
        />
      ) : null}
      <AdminRecords key={query.tab} all={allOrders} />
    </Desk>
  );
}
