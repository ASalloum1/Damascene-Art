import { lazy, Suspense, useImperativeHandle } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency as money, formatDate as date } from '../utils/formatters.js';
import Button from '../components/ui/Button.jsx';
import tabs from './HubTabs.module.css';
import Desk, { State } from '../../../shared/staff-orders/Desk.jsx';

const OnlineOrdersPage = lazy(() => import('./OnlineOrdersPage.jsx'));
const Followups = lazy(() => import('./ReturnFollowupsPage.jsx'));
const sections = [
  ['orders', 'الطلبات', 'Orders'],
  ['returns', 'المرتجعات', 'Returns'],
];

export default function CustomerOrdersHubPage({ navigationOptions: query, onFilterChange, onNavigate, canLeave }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  const onlineReturns = query.tab === 'returns';
  function confirmLeave() {
    return !document.querySelector('.od [data-edited=true]') || window.confirm(
      preferences.language === 'en'
        ? 'Discard unsent fulfilment messages?'
        : 'هل تريد تجاهل رسائل التجهيز التي لم تُرسل؟',
    );
  }
  useImperativeHandle(canLeave, () => confirmLeave);
  function change(values) {
    if ('open' in values && !values.customer && !confirmLeave()) return;
    onFilterChange(values);
  }
  return (
    <Desk
      query={query}
      variant={onlineReturns ? 'D' : 'G'}
      change={change}
      tabs={sections}
      kit={{
        products: catalog.data?.products,
        tabs,
        showToast,
        Button,
        money,
        date,
        onNavigate,
      }}
    >
      <Suspense fallback={<State loading />}>
        {onlineReturns ? <Followups /> : <OnlineOrdersPage user={user} />}
      </Suspense>
    </Desk>
  );
}
