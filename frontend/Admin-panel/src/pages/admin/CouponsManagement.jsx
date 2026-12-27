import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import CouponsWorkspace from '../../../../shared/CouponsWorkspace.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createCoupon,
  deleteCoupon,
  fetchCouponCustomers,
  fetchCoupons,
  updateCoupon,
} from '../../api/adminApi.js';

const COUPONS_API = {
  list: fetchCoupons,
  customers: fetchCouponCustomers,
  create: createCoupon,
  update: updateCoupon,
  remove: deleteCoupon,
};

export default function CouponsManagementPage({ navigationOptions, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();

  return (
    <CouponsWorkspace
      api={COUPONS_API}
      english={preferences.language === 'en'}
      notify={showToast}
      audience={navigationOptions.audience}
      search={navigationOptions.q}
      onFilterChange={onFilterChange}
    />
  );
}
