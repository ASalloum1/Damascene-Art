import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import wb from '../../../../shared/DailyWorkbench.module.css';
import { useManagementPrototype } from './useManagementPrototype.js';
import { DirectoryHead, FilterChips, ManagementHeader, PrototypeSwitcher, RecordDetails, RecordLink } from './ManagementPrototype.jsx';
import layout from './ManagementPrototype.module.css';
import TruncatedValue from '../../../../shared/TruncatedValue.jsx';
import { useState, useCallback, useEffect, useMemo } from 'react';
import {
  PlusCircle,
  Package,
  ShoppingCart,
  Users,
  Pencil,
  Power,
  PowerOff,
  Store,
  DollarSign,
  AlertTriangle,
} from 'lucide-react';
import DataTable from '../../components/ui/DataTable.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import InputField from '../../components/ui/InputField.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createStore,
  fetchStores,
  fetchUsers,
  serverFieldErrors,
  updateStore,
  updateStoreStatus,
} from '../../api/adminApi.js';
import { formatCurrency, toLatinNum } from '../../utils/formatters.js';
import styles from './StoresManagement.module.css';

const statusOptions = (en) => [
  { value: 'active', label: (en ? 'Active' : 'نشط') },
  { value: 'disabled', label: (en ? 'Disabled' : 'معطّل') },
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

const serverMessages = (en) => ({
  ...Object.fromEntries(Object.keys(SERVER_FIELD).map(key => [key, en ? 'Check this value' : 'القيمة غير مقبولة، راجعها'])),
  email: (en ? 'Enter a valid email address' : 'أدخل بريدًا إلكترونيًا صالحًا'),
  manager_id: (en ? 'Select an existing manager' : 'اختر مديرًا موجودًا'),
});

function validateStoreForm(form, en) {
  const errors = {};
  if (!form.name.trim()) errors.name = (en ? 'Enter the store name' : 'أدخل اسم المتجر');
  if (!form.managerId) errors.managerId = (en ? 'Select a store manager' : 'اختر مدير المتجر');
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    errors.email = (en ? 'Enter a valid email address' : 'أدخل بريدًا إلكترونيًا صالحًا');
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
  const { en, lang, variant, original, pageProps, dialogProps, switcher } = useManagementPrototype(styles.page, 'a');
  const statuses = statusOptions(en);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [recordId, setRecordId] = useState(null);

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
    setLoadError(null);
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
    const errors = validateStoreForm(form, en);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      const field = event.currentTarget.elements.namedItem(Object.keys(errors)[0]);
      field?.focus();
      return;
    }

    const fields = storeFields(form);
    setIsSaving(true);
    try {
      if (isNew) {
        await createStore(fields);
        showToast({ message: <>{en ? 'Store added' : 'تمت إضافة المتجر'} <bdi>{fields.name}</bdi></>, type: 'success' });
      } else {
        await updateStore(editingStore.id, fields);
        showToast({ message: <>{en ? 'Store updated' : 'تم تحديث بيانات المتجر'} <bdi>{fields.name}</bdi></>, type: 'success' });
      }
      setFormOpen(false);
      setEditingStore(null);
      reload();
    } catch (error) {
      console.error(
        `StoresManagementPage.handleSaveStore: ${isNew ? 'create' : `update ${editingStore.id}`} failed`,
        error,
      );
      setFormErrors(serverFieldErrors(error, SERVER_FIELD, serverMessages(en)));
      showToast({
        message: apiErrorMessage(error, { lang }),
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
          ? <>{en ? 'Store enabled' : 'تم تفعيل المتجر'} <bdi>{statusTarget.name}</bdi></>
          : <>{en ? 'Store disabled' : 'تم تعطيل المتجر'} <bdi>{statusTarget.name}</bdi></>,
        type: 'success',
      });
      setStatusTarget(null);
      reload();
    } catch (error) {
      console.error(`StoresManagementPage.handleConfirmToggle: store ${statusTarget.id}`, error);
      showToast({ message: apiErrorMessage(error, { lang }), type: 'error' });
    } finally {
      setIsTogglingStatus(false);
    }
  }

  const isNew = editingStore === null;
  const targetActive = statusTarget?.status === 'active';
  const disableLabel = en ? 'Disable store' : 'تعطيل المتجر';
  const enableLabel = en ? 'Enable store' : 'تشغيل المتجر';

  const statusOf = store => statuses.find(item => item.value === store.status)?.label ?? store.status_label;
  const term = query.trim().toLowerCase();
  const matchingStores = stores.filter(store =>
    !term || [store.name, store.manager?.name].some(value => value?.toLowerCase().includes(term))
  );
  const matches = statusFilter ? matchingStores.filter(store => store.status === statusFilter) : matchingStores;
  const current = matches.find(store => store.id === recordId) ?? matches[0];
  const filters = [{ value: '', label: en ? 'All' : 'الكل' }, ...statuses].map(option => ({
    ...option,
    count: toLatinNum(matchingStores.filter(store => !option.value || store.status === option.value).length),
  }));
  function badge(store) {
    return <Badge text={statusOf(store)} variant={STATUS_VARIANT[store.status] || 'default'} />;
  }

  function storeActions(store) {
    const active = store.status === 'active';
    return (
      <div className={layout.inline}>
        <button className={`${wb.secondaryBtn} ${wb.smallBtn}`} onClick={() => openEditModal(store)}>
          <Pencil size={14} />{en ? 'Edit' : 'تعديل'}
        </button>
        <button className={`${wb.secondaryBtn} ${wb.smallBtn}`} onClick={() => setStatusTarget(store)}>
          <PowerOff size={14} />{active ? (en ? 'Disable' : 'تعطيل') : (en ? 'Enable' : 'تفعيل')}
        </button>
      </div>
    );
  }

  const metrics = [
    { key: 'products_count', label: en ? 'Products' : 'المنتجات' },
    { key: 'orders_count', label: en ? 'Orders' : 'الطلبات' },
    { key: 'employees_count', label: en ? 'Staff' : 'الموظفون' },
    { key: 'monthly_revenue', label: en ? 'Monthly revenue' : 'إيرادات الشهر' },
  ].map(item => ({
    ...item,
    render: value => <bdi dir="ltr">{item.key === 'monthly_revenue' ? formatCurrency(value ?? 0) : toLatinNum(value ?? 0)}</bdi>,
  }));
  const identity = {
    key: 'name', label: en ? 'Store' : 'المتجر',
    render: (name, store) => {
      const summary = (
        <span className={layout.lines}>
          <strong><bdi>{name}</bdi></strong>
          <bdi>{store.manager?.name || (en ? 'No manager' : 'بدون مدير')}</bdi>
        </span>
      );
      return variant === 'c' ? (
        <RecordLink active={store.id === current?.id} onSelect={() => setRecordId(store.id)}>{summary}</RecordLink>
      ) : summary;
    },
  };
  const status = { key: 'status', label: en ? 'Status' : 'الحالة', render: (_, store) => badge(store) };
  const actions = { key: 'actions', label: en ? 'Actions' : 'إجراءات', render: (_, store) => storeActions(store) };

  let content;
  if (loadError) {
    content = (
      <div className={layout.feedback} role="alert">
        <EmptyState
          icon={AlertTriangle}
          title={en ? 'Could not load stores' : 'تعذّر تحميل المتاجر'}
          description={apiErrorMessage(loadError, { lang })}
          actionLabel={en ? 'Retry' : 'إعادة المحاولة'}
          onAction={reload}
        />
      </div>
    );
  } else if (isLoading && stores.length === 0) {
    content = <div role="status" className={layout.feedback}><EmptyState icon={Store} title={en ? 'Loading stores…' : 'جارٍ تحميل المتاجر…'} /></div>;
  } else if (stores.length === 0) {
    content = (
      <div className={layout.feedback}>
        <EmptyState
          icon={Store}
          title={en ? 'No stores yet' : 'لا توجد متاجر بعد'}
          description={en ? 'Add your first store to get started.' : 'أضف أول متجر ليظهر هنا.'}
          actionLabel={en ? 'Add store' : 'إضافة متجر'}
          onAction={openAddModal}
        />
      </div>
    );
  } else if (!original) {
    content = (
      <div className={variant === 'c' ? layout.split : layout.comparison}>
        <section className={wb.panel} aria-busy={isLoading}>
          <DirectoryHead title={en ? 'Stores' : 'المتاجر'} search={query} onSearch={setQuery} lang={lang}
            placeholder={en ? 'Search stores or managers…' : 'بحث باسم المتجر أو المدير…'}>
            <FilterChips label={status.label} options={filters} value={statusFilter} onChange={setStatusFilter} />
          </DirectoryHead>
          <DataTable lang={lang} rows={matches}
            headers={variant === 'b' ? [identity, status, ...metrics, actions] : [identity, status, metrics[3]]}
            emptyState={
              <EmptyState icon={Store} title={en ? 'No results' : 'لا توجد نتائج'}
                description={en ? 'Try another store or manager name.' : 'جرّب اسم متجر أو مدير آخر.'}
                actionLabel={en ? 'Reset filters' : 'مسح الفلاتر'}
                onAction={() => { setQuery(''); setStatusFilter(''); }} />
            } />
        </section>
        {variant === 'c' && current && (
          <RecordDetails title={<bdi>{current.name}</bdi>} badge={badge(current)}
            entries={[
              [en ? 'Manager' : 'المدير', <bdi>{current.manager?.name || '—'}</bdi>],
              [en ? 'Address' : 'العنوان', <bdi>{current.address || '—'}</bdi>],
              [en ? 'Email' : 'البريد الإلكتروني', <bdi dir="ltr">{current.email || '—'}</bdi>],
              [en ? 'Phone' : 'رقم الهاتف', <bdi dir="ltr">{current.phone || '—'}</bdi>],
              ...metrics.map(metric => [metric.label, metric.render(current[metric.key])]),
            ]}>
            {storeActions(current)}
          </RecordDetails>
        )}
      </div>
    );
  } else {
    content = (
      <div className={styles.storesGrid} aria-busy={isLoading}>
        {stores.map((store) => (
          <article key={store.id} className={styles.storeCard} aria-label={store.name}>
            <button
              type="button"
              className={styles.editCard}
              aria-label={en ? `Edit store ${store.name}` : `تعديل بيانات متجر ${store.name}`}
              aria-haspopup="dialog"
              onClick={() => openEditModal(store)}
            />
            {/* Card Header */}
            <div className={styles.storeCardHeader}>
              <div className={styles.storeIconWrapper}>
                <Store size={22} strokeWidth={1.5} className={styles.storeIcon} />
              </div>
              <div className={styles.storeInfo}>
                <h2 className={styles.storeName}><TruncatedValue>{store.name}</TruncatedValue></h2>
                <span className={styles.storeManager}>{en ? 'Manager' : 'المدير'}: <bdi>{store.manager?.name || '—'}</bdi></span>
              </div>
              <div className={styles.headerActions}>
                <Badge
                  text={statusOf(store)}
                  variant={STATUS_VARIANT[store.status] || 'default'}
                />
                <button
                  type="button"
                  className={styles.powerButton}
                  data-status={store.status}
                  aria-label={`${store.status === 'active' ? disableLabel : enableLabel} ${store.name}`}
                  title={store.status === 'active' ? disableLabel : enableLabel}
                  aria-haspopup="dialog"
                  disabled={isLoading || isTogglingStatus}
                  onClick={() => setStatusTarget(store)}
                >
                  <Power size={18} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className={styles.divider} />

            {/* Stats Grid */}
            <div className={styles.storeStats}>
              <div className={styles.statItem}>
                <Package size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>{en ? 'Products' : 'المنتجات'}</span>
                <span className={styles.statValue}>{toLatinNum(store.products_count ?? 0)}</span>
              </div>
              <div className={styles.statItem}>
                <ShoppingCart size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>{en ? 'Orders' : 'الطلبات'}</span>
                <span className={styles.statValue}>{toLatinNum(store.orders_count ?? 0)}</span>
              </div>
              <div className={styles.statItem}>
                <Users size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>{en ? 'Staff' : 'الموظفون'}</span>
                <span className={styles.statValue}>{toLatinNum(store.employees_count ?? 0)}</span>
              </div>
            </div>

            <div className={styles.revenueRow}>
              <div className={styles.revenueLabelGroup}>
                <DollarSign size={14} strokeWidth={1.8} className={styles.statIcon} />
                <span className={styles.statLabel}>{en ? 'Monthly revenue' : 'إيرادات الشهر:'}</span>
              </div>
              <span className={styles.revenueValue}><bdi dir="ltr">{formatCurrency(store.monthly_revenue ?? 0)}</bdi></span>
            </div>
          </article>
        ))}
      </div>
    );
  }

  return (
    <div {...pageProps}>
      {original ? (
        <header className={wb.pageHeader}>
          <div className={wb.pageHeadingGroup}>
            <div className={wb.headerGlyph} aria-hidden="true">
              <Store size={26} strokeWidth={2} />
            </div>
            <div>
              <h1 className={wb.pageTitle}>{en ? 'Store management' : 'إدارة المتاجر'}</h1>
              <p className={wb.pageSubtitle}>{en ? 'Manage stores and track their performance.' : 'إدارة ومراقبة أداء المتاجر المسجلة في المنصة'}</p>
            </div>
          </div>
          <div className={wb.headerActions}>
            <button type="button" className={`${wb.primaryBtn} ${styles.addStore}`}
              onClick={openAddModal} disabled={Boolean(loadError) || isLoading}>
              <PlusCircle size={16} aria-hidden="true" />
              <span>{en ? 'Add store' : 'إضافة متجر جديد'}</span>
            </button>
          </div>
        </header>
      ) : (
        <ManagementHeader icon={Store} title={en ? 'Store management' : 'إدارة المتاجر'}
          subtitle={en ? 'Track store performance and manage branch assignments.' : 'متابعة أداء المتاجر وإدارة بيانات الفروع ومديريها.'}
          action={en ? 'Add store' : 'إضافة متجر جديد'} addIcon={PlusCircle} onAdd={openAddModal}
          disabled={Boolean(loadError) || isLoading} />
      )}

      {content}

      {switcher && <PrototypeSwitcher {...switcher} />}

      {/* Add / Edit Store Modal */}
      <Modal
        isOpen={formOpen}
        onClose={closeFormModal}
        title={isNew ? (en ? 'Add store' : 'إضافة متجر جديد') : <>{en ? 'Edit store' : 'تعديل بيانات'} <bdi>{editingStore?.name}</bdi></>}
        {...dialogProps}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="ghost" onClick={closeFormModal} disabled={isSaving}>{en ? 'Cancel' : 'إلغاء'}</Button>
            <Button type="submit" form="store-form" loading={isSaving}>
              {isNew ? (en ? 'Create store' : 'إنشاء المتجر') : (en ? 'Save changes' : 'حفظ التغييرات')}
            </Button>
          </div>
        }
      >
        <form id="store-form" className={styles.formGrid} onSubmit={handleSaveStore} noValidate>
          <div className={styles.formFull}>
            <InputField
              label={en ? 'Store name' : 'اسم المتجر'}
              placeholder={en ? 'Enter the full store name' : 'أدخل اسم المتجر الكامل'}
              name="name"
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
              error={formErrors.name}
              required
            />
          </div>
          <div className={styles.formFull}>
            <TextArea
              label={en ? 'Description' : 'وصف المتجر'}
              placeholder={en ? 'Describe the store and its activities…' : 'أدخل وصفاً تفصيلياً للمتجر ونشاطه…'}
              name="description"
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
              error={formErrors.description}
              rows={3}
            />
          </div>
          <SelectField
            label={en ? 'Store manager' : 'مدير المتجر'}
            placeholder={managerOptions.length > 0 ? (en ? 'Select a manager' : 'اختر المدير المسؤول') : (en ? 'Add a store manager in User management first' : 'لا يوجد مدراء متاجر، أضف مديرًا من إدارة المستخدمين')}
            name="managerId"
            value={form.managerId}
            onChange={(e) => updateField('managerId', e.target.value)}
            options={managerOptions}
            error={formErrors.managerId}
            required
          />
          <SelectField
            label={en ? 'Status' : 'الحالة'}
            name="status"
            value={form.status}
            onChange={(e) => updateField('status', e.target.value)}
            options={statuses}
            error={formErrors.status}
          />
          <InputField
            label={en ? 'Email' : 'البريد الإلكتروني'}
            type="email" spellCheck={false}
            placeholder="store@example.com"
            name="email"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            error={formErrors.email}
          />
          <InputField
            label={en ? 'Phone' : 'رقم الهاتف'}
            type="tel"
            placeholder="+963 ..."
            name="phone"
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            error={formErrors.phone}
          />
          <div className={styles.formFull}>
            <InputField
              label={en ? 'Address' : 'العنوان الجغرافي'}
              placeholder={en ? 'City, street, building number or landmark' : 'المدينة، الشارع، رقم البناء أو علامة مميزة'}
              name="address"
              value={form.address}
              onChange={(e) => updateField('address', e.target.value)}
              error={formErrors.address}
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Toggle Status */}
      <ConfirmModal
        dialogProps={dialogProps}
        cancelLabel={en ? 'Cancel' : 'إلغاء'}
        isOpen={statusTarget !== null}
        onClose={() => { if (!isTogglingStatus) setStatusTarget(null); }}
        onConfirm={handleConfirmToggle}
        loading={isTogglingStatus}
        title={targetActive ? disableLabel : enableLabel}
        message={en
          ? <>{targetActive ? 'Disable' : 'Enable'} <bdi>{statusTarget?.name}</bdi>? This affects customer access to its products.</>
          : <>هل أنت متأكد من {targetActive ? 'تعطيل' : 'تشغيل'} متجر «<bdi>{statusTarget?.name}</bdi>»؟ سيؤثر هذا على إمكانية وصول العملاء للمنتجات.</>}
        confirmLabel={targetActive ? (en ? 'Disable' : 'تعطيل') : (en ? 'Enable' : 'تشغيل')}
        danger={targetActive}
      />
    </div>
  );
}
