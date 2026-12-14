import TruncatedValue from '../../../../shared/TruncatedValue.jsx';
import { useState, useCallback, useEffect, useMemo } from 'react';
import {
  PlusCircle,
  Package,
  ShoppingCart,
  Users,
  Pencil,
  PowerOff,
  Store,
  DollarSign,
  AlertTriangle,
} from 'lucide-react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import InputField from '../../components/ui/InputField.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createStore,
  describeApiError,
  fetchStores,
  fetchUsers,
  serverFieldErrors,
  updateStore,
  updateStoreStatus,
} from '../../api/adminApi.js';
import { formatCurrency, toLatinNum } from '../../utils/formatters.js';
import styles from './StoresManagement.module.css';

// ApiPresenter::normalizeStoreStatus keys; labels come from the API.
const STATUS_OPTIONS = [
  { value: 'active', label: 'نشط' },
  { value: 'disabled', label: 'معطّل' },
];

const STATUS_VARIANT = {
  active: 'success',
  disabled: 'danger',
};

const EMPTY_FORM = {
  name: '',
  description: '',
  managerId: '',
  email: '',
  phone: '',
  address: '',
  status: 'active',
};

const SERVER_FIELD = {
  name: 'name',
  description: 'description',
  manager_id: 'managerId',
  email: 'email',
  phone: 'phone',
  address: 'address',
  status: 'status',
};

const SERVER_MESSAGES = {
  email: 'أدخل بريدًا إلكترونيًا صالحًا',
  manager_id: 'اختر مديرًا موجودًا',
};

function validateStoreForm(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = 'أدخل اسم المتجر';
  if (!form.managerId) errors.managerId = 'اختر مدير المتجر';
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    errors.email = 'أدخل بريدًا إلكترونيًا صالحًا';
  }
  return errors;
}

function storeFields(form) {
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    // store_managers.id, not users.id (see adminApi.js).
    manager_id: Number(form.managerId),
    email: form.email.trim() || null,
    phone: form.phone.trim() || null,
    address: form.address.trim() || null,
    status: form.status,
  };
}

export default function StoresManagementPage() {
  const { showToast } = useToast();

  const [stores, setStores]       = useState([]);
  const [managers, setManagers]   = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // `editingStore` is null while adding.
  const [formOpen, setFormOpen]         = useState(false);
  const [editingStore, setEditingStore] = useState(null);
  const [form, setForm]                 = useState({ ...EMPTY_FORM });
  const [formErrors, setFormErrors]     = useState({});
  const [isSaving, setIsSaving]         = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    Promise.all([fetchStores(options), fetchUsers({ role: 'store-manager' }, options)])
      .then(([storesData, usersData]) => {
        setStores(storesData?.stores || []);
        setManagers((usersData?.users || []).filter((u) => u.store_manager_id));
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('StoresManagementPage: loading stores failed', error);
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  const managerOptions = useMemo(
    () => managers.map((u) => ({ value: String(u.store_manager_id), label: u.full_name })),
    [managers]
  );

  function updateField(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setFormErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  function openAddModal() {
    setEditingStore(null);
    setForm({ ...EMPTY_FORM });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEditModal(store) {
    setEditingStore(store);
    setForm({
      name: store.name || '',
      description: store.description || '',
      managerId: store.manager?.store_manager_id ? String(store.manager.store_manager_id) : '',
      email: store.email || '',
      phone: store.phone || '',
      address: store.address || '',
      status: store.status || 'active',
    });
    setFormErrors({});
    setFormOpen(true);
  }

  function closeFormModal() {
    if (isSaving) return;
    setFormOpen(false);
    setEditingStore(null);
    setFormErrors({});
  }

  async function handleSaveStore(event) {
    event?.preventDefault();
    const isNew = editingStore === null;
    const errors = validateStoreForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const fields = storeFields(form);
    setIsSaving(true);
    try {
      if (isNew) {
        await createStore(fields);
        showToast({ message: <>تمت إضافة المتجر "<bdi>{fields.name}</bdi>"</>, type: 'success' });
      } else {
        await updateStore(editingStore.id, fields);
        showToast({ message: <>تم تحديث بيانات المتجر "<bdi>{fields.name}</bdi>"</>, type: 'success' });
      }
      setFormOpen(false);
      setEditingStore(null);
      reload();
    } catch (error) {
      console.error(
        `StoresManagementPage.handleSaveStore: ${isNew ? 'create' : `update ${editingStore.id}`} failed`,
        error,
      );
      setFormErrors(serverFieldErrors(error, SERVER_FIELD, SERVER_MESSAGES));
      showToast({
        message: describeApiError(error, isNew ? 'تعذّرت إضافة المتجر' : 'تعذّر تحديث المتجر'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmToggle() {
    if (!statusTarget) return;
    const nextStatus = statusTarget.status === 'active' ? 'disabled' : 'active';
    setIsTogglingStatus(true);
    try {
      await updateStoreStatus(statusTarget.id, nextStatus);
      showToast({
        message: nextStatus === 'active'
          ? <>تم تفعيل المتجر "<bdi>{statusTarget.name}</bdi>"</>
          : <>تم تعطيل المتجر "<bdi>{statusTarget.name}</bdi>"</>,
        type: 'success',
      });
      setStatusTarget(null);
      reload();
    } catch (error) {
      console.error(`StoresManagementPage.handleConfirmToggle: store ${statusTarget.id}`, error);
      showToast({ message: describeApiError(error, 'تعذّر تغيير حالة المتجر'), type: 'error' });
    } finally {
      setIsTogglingStatus(false);
    }
  }

  const isNew = editingStore === null;
  const targetActive = statusTarget?.status === 'active';

  let content;
  if (loadError) {
    content = (
      <div role="alert">
        <EmptyState
          icon={AlertTriangle}
          title="تعذّر تحميل المتاجر"
          description={describeApiError(loadError)}
          actionLabel="إعادة المحاولة"
          onAction={reload}
        />
      </div>
    );
  } else if (isLoading && stores.length === 0) {
    content = <EmptyState icon={Store} title="جارٍ تحميل المتاجر" />;
  } else if (stores.length === 0) {
    content = (
      <EmptyState
        icon={Store}
        title="لا توجد متاجر بعد"
        description="أضف أول متجر ليظهر هنا."
        actionLabel="إضافة متجر"
        onAction={openAddModal}
      />
    );
  } else {
    content = (
      <div className={styles.storesGrid} aria-busy={isLoading}>
        {stores.map((store) => (
          <article key={store.id} className={styles.storeCard} aria-label={store.name}>
            {/* Card Header */}
            <div className={styles.storeCardHeader}>
              <div className={styles.storeIconWrapper}>
                <Store size={22} strokeWidth={1.5} className={styles.storeIcon} />
              </div>
              <div className={styles.storeInfo}>
                <h3 className={styles.storeName}><TruncatedValue>{store.name}</TruncatedValue></h3>
                <span className={styles.storeManager}>المدير: <bdi>{store.manager?.name || '—'}</bdi></span>
              </div>
              <div className={styles.headerActions}>
                <Badge
                  text={store.status_label}
                  variant={STATUS_VARIANT[store.status] || 'default'}
                />
                <ActionMenu
                  actions={[
                    {
                      label: 'تعديل البيانات',
                      icon: Pencil,
                      onClick: () => openEditModal(store),
                    },
                    {
                      label: store.status === 'active' ? 'تعطيل المتجر' : 'تفعيل المتجر',
                      icon: PowerOff,
                      danger: store.status === 'active',
                      onClick: () => setStatusTarget(store),
                    },
                  ]}
                />
              </div>
            </div>

            <div className={styles.divider} />

            {/* Stats Grid */}
            <div className={styles.storeStats}>
              <div className={styles.statItem}>
                <Package size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>المنتجات</span>
                <span className={styles.statValue}>{toLatinNum(store.products_count ?? 0)}</span>
              </div>
              <div className={styles.statItem}>
                <ShoppingCart size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>الطلبات</span>
                <span className={styles.statValue}>{toLatinNum(store.orders_count ?? 0)}</span>
              </div>
              <div className={styles.statItem}>
                <Users size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>الموظفين</span>
                <span className={styles.statValue}>{toLatinNum(store.employees_count ?? 0)}</span>
              </div>
            </div>

            <div className={styles.revenueRow}>
              <div className={styles.revenueLabelGroup}>
                <DollarSign size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>إيرادات الشهر:</span>
              </div>
              <span className={styles.revenueValue}>{formatCurrency(store.monthly_revenue ?? 0)}</span>
            </div>
          </article>
        ))}
      </div>
    );
  }

  return (
    <div className={`${styles.page} page-enter`}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <div className={styles.headerTitleGroup}>
          <h1 className={styles.pageTitle}>إدارة المتاجر</h1>
          <p className={styles.pageSubtitle}>إدارة ومراقبة أداء المتاجر المسجلة في المنصة</p>
        </div>
        <Button icon={PlusCircle} onClick={openAddModal} disabled={Boolean(loadError) || isLoading}>
          إضافة متجر جديد
        </Button>
      </div>

      {content}

      {/* Add / Edit Store Modal */}
      <Modal
        isOpen={formOpen}
        onClose={closeFormModal}
        title={isNew ? 'إضافة متجر جديد' : <>تعديل بيانات "<bdi>{editingStore?.name}</bdi>"</>}
        size="md"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="ghost" onClick={closeFormModal} disabled={isSaving}>إلغاء</Button>
            <Button type="submit" form="store-form" loading={isSaving}>
              {isNew ? 'إنشاء المتجر' : 'حفظ التغييرات'}
            </Button>
          </div>
        }
      >
        <form id="store-form" className={styles.formGrid} onSubmit={handleSaveStore} noValidate>
          <div className={styles.formFull}>
            <InputField
              label="اسم المتجر"
              placeholder="أدخل اسم المتجر الكامل"
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
              error={formErrors.name}
              required
            />
          </div>
          <div className={styles.formFull}>
            <TextArea
              label="وصف المتجر"
              placeholder="أدخل وصفاً تفصيلياً للمتجر ونشاطه..."
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
              error={formErrors.description}
              rows={3}
            />
          </div>
          <SelectField
            label="مدير المتجر"
            placeholder={managerOptions.length > 0 ? 'اختر المدير المسؤول' : 'لا يوجد مدراء متاجر، أضف مديرًا من إدارة المستخدمين'}
            value={form.managerId}
            onChange={(e) => updateField('managerId', e.target.value)}
            options={managerOptions}
            error={formErrors.managerId}
            required
          />
          <SelectField
            label="الحالة"
            value={form.status}
            onChange={(e) => updateField('status', e.target.value)}
            options={STATUS_OPTIONS}
            error={formErrors.status}
          />
          <InputField
            label="البريد الإلكتروني"
            type="email"
            placeholder="store@example.com"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            error={formErrors.email}
          />
          <InputField
            label="رقم الهاتف"
            type="tel"
            placeholder="+963 ..."
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            error={formErrors.phone}
          />
          <div className={styles.formFull}>
            <InputField
              label="العنوان الجغرافي"
              placeholder="المدينة، الشارع، رقم البناء أو علامة مميزة"
              value={form.address}
              onChange={(e) => updateField('address', e.target.value)}
              error={formErrors.address}
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Toggle Status */}
      <ConfirmModal
        isOpen={statusTarget !== null}
        onClose={() => { if (!isTogglingStatus) setStatusTarget(null); }}
        onConfirm={handleConfirmToggle}
        loading={isTogglingStatus}
        title={targetActive ? 'تعطيل المتجر' : 'تفعيل المتجر'}
        message={<>هل أنت متأكد من {targetActive ? 'تعطيل' : 'تفعيل'} متجر "<bdi>{statusTarget?.name}</bdi>"؟ سيؤثر هذا على إمكانية وصول العملاء للمنتجات.</>}
        confirmLabel={targetActive ? 'تعطيل' : 'تفعيل'}
        danger={targetActive}
      />
    </div>
  );
}
