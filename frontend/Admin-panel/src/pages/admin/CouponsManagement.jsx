import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import CouponsWorkspace from '../../../../shared/CouponsWorkspaceVariants.jsx'; // PROTOTYPE (#96)
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import InputField from '../../components/ui/InputField.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createCoupon,
  deleteCoupon,
  fetchCouponCustomers,
  fetchCoupons,
  updateCoupon,
} from '../../api/adminApi.js';

const UI = { Button, Modal, ConfirmModal, InputField, SelectField, DataTable, ActionMenu, Badge, EmptyState };

const COUPONS_API = {
  list: fetchCoupons,
  customers: fetchCouponCustomers,
  create: createCoupon,
  update: updateCoupon,
  remove: deleteCoupon,
};

export default function CouponsManagementPage() {
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();

  return (
    <CouponsWorkspace
      api={COUPONS_API}
      ui={UI}
      english={preferences.language === 'en'}
      notify={showToast}
    />
  );
}
