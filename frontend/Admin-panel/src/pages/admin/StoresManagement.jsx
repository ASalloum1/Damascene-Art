import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import wb from '../../../../shared/DailyWorkbench.module.css';
import { useManagementPrototype } from './useManagementPrototype.js';
import layout from './ManagementPrototype.module.css';
import TruncatedValue from '../../../../shared/TruncatedValue.jsx';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  PlusCircle,
  Package,
  ShoppingCart,
  Users,
  Power,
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
// Owner 2026-12-21: the dialog's sections read as tabs, in the orders and reports hub style.
import hub from './HubTabs.module.css';
import BranchFields from './BranchFields.jsx';
import { formatCoordinates, parsePoint, visitDefaults } from './branchVisit.js';

const statusOptions = (en) => [
  { value: 'active', label: (en ? 'Active' : 'نشط') },
  { value: 'disabled', label: (en ? 'Disabled' : 'معطّل') },
];

const STATUS_VARIANT = {
  active: 'success',
  disabled: 'danger',
};

const EMPTY_FORM = {
  ...visitDefaults,
  name: '',
  description: '',
  managerId: '',
  phone: '',
  landline: '',
  address: '',
  status: 'active',
};

const SERVER_FIELD = {
  name: 'name',
  description: 'description',
  manager_id: 'managerId',
  phone: 'phone',
  landline: 'landline',
  address: 'address',
  status: 'status',
  'visit.lat': 'coordinates',
  'visit.lng': 'coordinates',
  'visit.opens': 'opens',
  'visit.closes': 'closes',
  'visit.off': 'off',
  'visit.name_en': 'name_en',
  'visit.address_en': 'address_en',
  'visit.description_en': 'description_en',
};

// The order the fields appear in, store section first: a failed save focuses the earliest one (#368).
const FIELD_ORDER = [
  'name', 'name_en', 'description', 'description_en', 'managerId', 'status', 'phone', 'landline', 'address', 'address_en',
  'coordinates', 'opens', 'closes', 'off',
];
// Owner 2026-12-21: the English fields sit beside their Arabic ones in the store section.
const sectionOf = key => key in visitDefaults && !key.endsWith('_en') ? 'visit' : 'store';

// Owner 2026-12-21: one hint for every English field, under the last row of the store section.
const ENGLISH_HINT_ID = 'store-english-hint';

const SECTION_IDS = ['store', 'visit'];
const sectionTitles = en => en ? { store: 'Store', visit: 'Location & hours' } : { store: 'بيانات المتجر', visit: 'الموقع والدوام' };

const coordinateError = en => en ? 'Enter latitude, longitude' : 'أدخل خط العرض ثم خط الطول ضمن النطاق الصحيح';

const serverMessages = (en) => ({
  ...Object.fromEntries(Object.keys(SERVER_FIELD).map(key => [key, en ? 'Check this value' : 'القيمة غير مقبولة، راجعها'])),
  manager_id: (en ? 'Select an existing manager' : 'اختر مديرًا موجودًا'),
  'visit.lat': coordinateError(en),
  'visit.lng': coordinateError(en),
  'visit.opens': en ? 'Enter opening time' : 'حدّد وقت الفتح',
  'visit.closes': en ? 'Closing time must be after opening' : 'لازم يكون الإغلاق بعد الفتح',
  'visit.off': en ? 'Keep at least one working day' : 'اترك يوم عمل واحد على الأقل',
  'visit.name_en': en ? 'Use up to 255 characters' : 'الحد الأقصى 255 حرف',
});

function validateStoreForm(form, en) {
  const errors = {};
  if (!form.name.trim()) errors.name = (en ? 'Enter the store name' : 'أدخل اسم المتجر');
  if (!form.managerId) errors.managerId = (en ? 'Select a store manager' : 'اختر مدير المتجر');
  if (form.coordinates.trim() && !parsePoint(form.coordinates)) errors.coordinates = coordinateError(en);
  if (!form.opens) errors.opens = en ? 'Enter opening time' : 'حدّد وقت الفتح';
  if (!form.closes || form.closes <= form.opens) errors.closes = en ? 'Closing time must be after opening' : 'لازم يكون الإغلاق بعد الفتح';
  if (form.off.length === 7) errors.off = en ? 'Keep at least one working day' : 'اترك يوم عمل واحد على الأقل';
  if (form.name_en.length > 255) errors.name_en = en ? 'Use up to 255 characters' : 'الحد الأقصى 255 حرف';
  return errors;
}

function storeFields(form) {
  return {
    visit: {
      ...(parsePoint(form.coordinates) ?? { lat: null, lng: null }),
      opens: form.opens, closes: form.closes, off: form.off,
      name_en: form.name_en.trim(), address_en: form.address_en.trim(), description_en: form.description_en.trim(),
    },
    name: form.name.trim(),
    description: form.description.trim() || null,
    // store_managers.id, not users.id (see adminApi.js).
    manager_id: Number(form.managerId),
    phone: form.phone.trim() || null,
    landline: form.landline.trim() || null,
    address: form.address.trim() || null,
    status: form.status,
  };
}

export default function StoresManagementPage() {
  const { showToast } = useToast();
  const { en, lang, pageProps, dialogProps } = useManagementPrototype(styles.page, 'a');
  const statuses = statusOptions(en);
  const [section, setSection] = useState('store');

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
  // #334: a second press before React re-renders must not send a second request.
  const togglingRef = useRef(false);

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
    () => managers.map((u) => ({
      value: String(u.store_manager_id),
      label: u.status === 'disabled' ? `\u2068${u.full_name}\u2069 (${en ? 'disabled' : 'معطّل'})` : u.full_name,
    })),
    [managers, en]
  );
  const selectedManager = managers.find(manager => String(manager.store_manager_id) === form.managerId);

  // Arrow keys follow the reading direction; Home and End go to the first and last tab.
  function handleSectionKeyDown(event) {
    const index = SECTION_IDS.indexOf(section);
    const steps = { [en ? 'ArrowRight' : 'ArrowLeft']: 1, [en ? 'ArrowLeft' : 'ArrowRight']: -1 };
    let next;
    if (event.key in steps) next = SECTION_IDS[(index + steps[event.key] + SECTION_IDS.length) % SECTION_IDS.length];
    else if (event.key === 'Home') next = SECTION_IDS[0];
    else if (event.key === 'End') next = SECTION_IDS[SECTION_IDS.length - 1];
    else return;
    event.preventDefault();
    setSection(next);
    document.getElementById(`store-tab-${next}`)?.focus();
  }

  function updateField(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setFormErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  function openAddModal() {
    setSection('store');
    setEditingStore(null);
    setForm({ ...EMPTY_FORM });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEditModal(store) {
    setSection('store');
    setEditingStore(store);
    setForm({
      ...visitDefaults,
      ...store.visit,
      coordinates: formatCoordinates(store.visit),
      name_en: store.visit?.name_en || '',
      description_en: store.visit?.description_en || '',
      address_en: store.visit?.address_en || '',
      name: store.name || '',
      description: store.description || '',
      managerId: store.manager?.store_manager_id ? String(store.manager.store_manager_id) : '',
      phone: store.phone || '',
      landline: store.landline || '',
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
    const element = event.currentTarget;
    // The server lists errors in its own order, so open the section of the earliest field in the form.
    function focusFirstError(errors) {
      const key = FIELD_ORDER.find(field => errors[field]);
      if (!key) return;
      // Render the section first: after a request, the next frame can come before React's own render.
      flushSync(() => setSection(sectionOf(key)));
      element.elements.namedItem(key)?.focus();
    }

    const isNew = editingStore === null;
    const errors = validateStoreForm(form, en);
    // ADR 0034: errors on unchanged fields stay until the server's answer replaces them.
    setFormErrors((current) => ({ ...current, ...errors }));
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors);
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
      // ADR 0034: only a 422 answers for the fields; another failure leaves their lines as they were.
      if (error?.status === 422) {
        const fields = serverFieldErrors(error, SERVER_FIELD, serverMessages(en));
        setFormErrors(fields);
        focusFirstError(fields);
      }
      showToast({
        message: apiErrorMessage(error, { lang }),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmToggle() {
    if (!statusTarget || togglingRef.current) return;
    const nextStatus = statusTarget.status === 'active' ? 'disabled' : 'active';
    togglingRef.current = true;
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
      togglingRef.current = false;
      setIsTogglingStatus(false);
    }
  }

  const isNew = editingStore === null;
  const targetActive = statusTarget?.status === 'active';
  const disableLabel = en ? 'Disable store' : 'تعطيل المتجر';
  const enableLabel = en ? 'Enable store' : 'تفعيل المتجر';

  const statusOf = store => statuses.find(item => item.value === store.status)?.label ?? store.status_label;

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
              // Review S3: no edit while a status change or the re-read after a save runs, so the form opens
              // from the refreshed branch.
              disabled={isLoading || isTogglingStatus}
              onClick={() => openEditModal(store)}
            />
            {/* Card Header */}
            <div className={styles.storeCardHeader}>
              <div className={styles.storeIconWrapper}>
                <Store size={22} strokeWidth={1.5} className={styles.storeIcon} />
              </div>
              <div className={styles.storeInfo}>
                <h2 className={styles.storeName}><TruncatedValue>{store.name}</TruncatedValue></h2>
                {!store.has_location && <span className={styles.missing}>{en ? 'No location' : 'بلا موقع'}</span>}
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

      {content}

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
          <div className={`${hub.tabBar} ${styles.sections}`} role="tablist" aria-label={en ? 'Store form sections' : 'أقسام نموذج المتجر'}>
            {Object.entries(sectionTitles(en)).map(([id, title]) => {
              const selected = section === id;
              return <button type="button" key={id} id={`store-tab-${id}`} role="tab" aria-selected={selected}
                aria-controls={selected ? `store-panel-${id}` : undefined} tabIndex={selected ? 0 : -1}
                className={`${hub.tabBtn} ${selected ? hub.tabActive : ''}`}
                onClick={() => setSection(id)} onKeyDown={handleSectionKeyDown}>{title}</button>;
            })}
          </div>
          {section === 'store' && <div role="tabpanel" id="store-panel-store" aria-labelledby="store-tab-store" className={styles.panel}>
          <InputField
            label={en ? 'Store name' : 'اسم المتجر'}
            placeholder={en ? 'Enter the full store name' : 'أدخل اسم المتجر الكامل'}
            name="name"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            error={formErrors.name}
            required
          />
          <InputField
            label={en ? 'English name' : 'اسم المتجر بالإنجليزية'}
            aria-describedby={ENGLISH_HINT_ID}
            name="name_en"
            value={form.name_en}
            onChange={(e) => updateField('name_en', e.target.value)}
            error={formErrors.name_en}
          />
          <TextArea
            label={en ? 'Description' : 'وصف المتجر'}
            placeholder={en ? 'Describe the store and its activities…' : 'أدخل وصفاً تفصيلياً للمتجر ونشاطه…'}
            name="description"
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
            error={formErrors.description}
            autoGrow
          />
          <TextArea
            label={en ? 'English description' : 'الوصف بالإنجليزية'}
            aria-describedby={ENGLISH_HINT_ID}
            name="description_en"
            value={form.description_en}
            onChange={(e) => updateField('description_en', e.target.value)}
            error={formErrors.description_en}
            autoGrow
          />
          <SelectField
            label={en ? 'Store manager' : 'مدير المتجر'}
            placeholder={managerOptions.length > 0 ? (en ? 'Select a manager' : 'اختر المدير المسؤول') : (en ? 'Add a store manager in User management first' : 'لا يوجد مدراء متاجر، أضف مديرًا من إدارة المستخدمين')}
            name="managerId"
            value={form.managerId}
            onChange={(e) => updateField('managerId', e.target.value)}
            options={managerOptions}
            error={formErrors.managerId}
            warning={selectedManager?.status === 'disabled'
              ? (en ? "This account is disabled and can't sign in until it is enabled." : 'هذا الحساب معطّل ولا يستطيع تسجيل الدخول حتى يُفعَّل.')
              : undefined}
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
          {/* Owner decisions: no branch email field (2026-12-20); the landline sits beside the phone (2026-12-21). */}
          <InputField
            label={en ? 'Phone' : 'رقم الهاتف'}
            type="tel"
            placeholder="+963 ..."
            name="phone"
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            error={formErrors.phone}
          />
          <InputField
            label={en ? 'Landline' : 'رقم الهاتف الأرضي'}
            type="tel"
            placeholder="011 ..."
            name="landline"
            value={form.landline}
            onChange={(e) => updateField('landline', e.target.value)}
            error={formErrors.landline}
          />
          <InputField
            label={en ? 'Address' : 'العنوان الجغرافي'}
            placeholder={en ? 'City, street, building or landmark' : 'المدينة، الشارع، رقم البناء أو علامة مميزة'}
            name="address"
            value={form.address}
            onChange={(e) => updateField('address', e.target.value)}
            error={formErrors.address}
          />
          <InputField
            label={en ? 'English address' : 'العنوان بالإنجليزية'}
            aria-describedby={ENGLISH_HINT_ID}
            name="address_en"
            value={form.address_en}
            onChange={(e) => updateField('address_en', e.target.value)}
            error={formErrors.address_en}
          />
          <p id={ENGLISH_HINT_ID} className={`${styles.formFull} ${styles.englishHint}`}>
            {en ? 'Any English field left empty uses the automatic translation when available, otherwise Arabic.'
              : 'إذا تركت أي حقل بالإنجليزية فارغ، بيظهر النص المترجم تلقائياً، أو العربي إذا ما توفّرت ترجمة.'}
          </p>
          </div>}
          {formOpen && section === 'visit' && <div role="tabpanel" id="store-panel-visit" aria-labelledby="store-tab-visit" className={styles.formFull}>
            <BranchFields {...{ en, form, updateField }} errors={formErrors} dark={pageProps['data-theme'] === 'dark'}/>
          </div>}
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
          : <>هل أنت متأكد من {targetActive ? 'تعطيل' : 'تفعيل'} متجر «<bdi>{statusTarget?.name}</bdi>»؟ سيؤثر هذا على إمكانية وصول العملاء للمنتجات.</>}
        confirmLabel={targetActive ? (en ? 'Disable' : 'تعطيل') : (en ? 'Enable' : 'تفعيل')}
        danger={targetActive}
      />
    </div>
  );
}
