import { useMemo } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import CouponsWorkspace from '../../../shared/CouponsWorkspace.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import InputField from '../components/ui/InputField.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useToast } from '../components/ui/toastContext.js';

const UI = { Button, Modal, InputField, EmptyState };

export default function CouponsPage({ navigationOptions, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const { request } = useStoreManager();
  const { showToast } = useToast();

  const api = useMemo(() => ({
    list: (signal) => request('coupons', signal),
    customers: (signal) => request('couponCustomers', signal),
    create: (body) => request('createCoupon', body),
    update: (audience, couponId, body) => request('updateCoupon', audience, couponId, body),
    remove: (audience, couponId) => request('deleteCoupon', audience, couponId),
  }), [request]);

  return (
    <CouponsWorkspace
      api={api}
      ui={UI}
      english={preferences.language === 'en'}
      notify={showToast}
      audience={navigationOptions.audience}
      onAudience={(audience) => onFilterChange({ audience })}
    />
  );
}
