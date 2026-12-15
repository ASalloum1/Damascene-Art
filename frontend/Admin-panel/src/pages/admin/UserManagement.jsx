import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { lazy, Suspense, useState, useMemo, useCallback, useEffect } from 'react';
import {
  UserPlus,
  Users,
  Shield,
  Store,
  ShoppingBag,
  Eye,
  Pencil,
  KeyRound,
  CheckCircle,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import StatCard from '../../components/ui/StatCard.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import FilterBar from '../../components/ui/FilterBar.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import Modal from '../../components/ui/Modal.jsx';
import InputField from '../../components/ui/InputField.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createUser,
  describeApiError,
  fetchStores,
  fetchUsers,
  resetUserPassword,
  serverFieldErrors,
  updateUser,
  updateUserStatus,
} from '../../api/adminApi.js';
import { formatDate, relativeTime, toLatinNum } from '../../utils/formatters.js';
import styles from './UserManagement.module.css';

// Backend role and status keys (BackofficeService::normalizeRole,
// ApiPresenter::normalizeUserStatus). Labels come from the API as well.
const ROLE_OPTIONS = [
  { value: 'admin', label: 'أدمن' },
  { value: 'store-manager', label: 'مدير متجر' },
  { value: 'online-manager', label: 'مدير أونلاين' },
  { value: 'customers', label: 'عميل' },
];

const STATUS_OPTIONS = [
  { value: 'active', label: 'نشط' },
  { value: 'disabled', label: 'معطّل' },
];

const ROLE_VARIANT = {
  admin: 'danger',
  'store-manager': 'gold',
  'online-manager': 'purple',
  customers: 'success',
};

const STATUS_VARIANT = {
  active: 'success',
  disabled: 'danger',
};

const PAGE_SIZE = 10;

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  password: '',
  passwordConfirmation: '',
  role: '',
  storeId: '',
  status: 'active',
};

const EMPTY_RESET = { password: '', passwordConfirmation: '' };

// Backend field → form field.
const SERVER_FIELD = {
  first_name: 'firstName',
  last_name: 'lastName',
  email: 'email',
  phone: 'phone',
  password: 'password',
  role: 'role',
  status: 'status',
  store_id: 'storeId',
};

// Arabic text for the backend's English validation messages.
const SERVER_MESSAGES = {
  email: (text) =>
    /taken/i.test(text) ? 'هذا البريد مستخدم لحساب آخر' : 'أدخل بريدًا إلكترونيًا صالحًا',
  password: (text) =>
    /confirm/i.test(text)
      ? 'كلمتا المرور غير متطابقتين'
      : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل',
  store_id: 'المتجر المختار غير موجود',
};

function toRow(user) {
  return {
    id: user.id,
    firstName: user.first_name || '',
    lastName: user.last_name || '',
    fullName: user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim(),
    email: user.email,
    phone: user.phone || '',
    roleKey: user.role,
    role: user.role_label,
    statusKey: user.status,
    status: user.status_label,
    storeId: user.store?.id ?? null,
    store: user.store?.name || '',
    registeredAt: user.registered_at,
    lastActive: user.last_active_at,
  };
}

function validateUserForm(form, { withPassword }) {
  const errors = {};
  if (!form.firstName.trim()) errors.firstName = 'أدخل الاسم الأول';
  if (!form.lastName.trim()) errors.lastName = 'أدخل اسم العائلة';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'أدخل بريدًا إلكترونيًا صالحًا';
  if (!form.role) errors.role = 'اختر الدور';
  if (withPassword) {
    if (form.password.length < 8) errors.password = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل';
    if (form.password !== form.passwordConfirmation) {
      errors.passwordConfirmation = 'كلمتا المرور غير متطابقتين';
    }
  }
  return errors;
}

function userFields(form) {
  return {
    first_name: form.firstName.trim(),
    last_name: form.lastName.trim(),
    email: form.email.trim(),
    phone: form.phone.trim() || null,
    role: form.role,
    status: form.status,
    // Only a store manager is linked to a store; the backend moves the
    // chosen store to this manager, and `null` («بدون متجر») releases it.
    ...(form.role === 'store-manager' ? { store_id: form.storeId ? Number(form.storeId) : null } : {}),
  };
}

const CustomerCount = import.meta.env.DEV ? lazy(() => import('./CustomerCountPrototype.jsx')) : null;

export default function UserManagementPage({ navigationOptions = {}, onFilterChange }) {
  const preview = import.meta.env.DEV && ['B', 'D', 'F', 'G', 'H'].includes(navigationOptions.variant);
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();

  // Data
  const [users, setUsers]         = useState([]);
  const [stores, setStores]       = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Filter state
  const [search, setSearch]       = useState('');
  const [roleFilter, setRole]     = useState('');
  const [statusFilter, setStatus] = useState('');

  // Pagination
  const [page, setPage]           = useState(1);
  const [pageSize, setPageSize]   = useState(PAGE_SIZE);

  // Selection state
  const [selectedIds, setSelectedIds] = useState([]);

  // Modal state: `editingUser` is null while adding.
  const [formOpen, setFormOpen]       = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm]               = useState({ ...EMPTY_FORM });
  const [formErrors, setFormErrors]   = useState({});
  const [isSaving, setIsSaving]       = useState(false);
  const [viewUser, setViewUser]       = useState(null);
  const customerEnglish = preview && viewUser?.roleKey === 'customers' && preferences.language === 'en';
  const [resetUser, setResetUser]     = useState(null);
  const [resetForm, setResetForm]     = useState({ ...EMPTY_RESET });
  const [resetErrors, setResetErrors] = useState({});
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    Promise.all([fetchUsers({}, options), fetchStores(options)])
      .then(([usersData, storesData]) => {
        const rows = (usersData?.users || []).map(toRow);
        setUsers(rows);
        if (import.meta.env.DEV && preview && navigationOptions.customer === 'first') {
          import('../../../../shared/staff-orders/prototypeOnlyRefusals.js').then(({ customerPreview }) => {
            if (!controller.signal.aborted) setViewUser(rows.find(row => row.email === customerPreview && row.roleKey === 'customers') ?? null);
          });
        }
        setStores(storesData?.stores || []);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('UserManagementPage: loading users failed', error);
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey, preview, navigationOptions.customer]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  // Computed stats
  const stats = useMemo(() => {
    const counts = { total: users.length, admins: 0, managers: 0, customers: 0 };
    for (const user of users) {
      if (user.roleKey === 'admin') counts.admins += 1;
      else if (user.roleKey === 'store-manager' || user.roleKey === 'online-manager') counts.managers += 1;
      else if (user.roleKey === 'customers') counts.customers += 1;
    }
    return counts;
  }, [users]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchSearch =
        !s ||
        u.fullName.toLowerCase().includes(s) ||
        u.email.toLowerCase().includes(s);
      const matchRole   = !roleFilter   || u.roleKey   === roleFilter;
      const matchStatus = !statusFilter || u.statusKey === statusFilter;
      return matchSearch && matchRole && matchStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const pagedRows = useMemo(() =>
    filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page, pageSize]
  );

  const resetFilters = useCallback(() => {
    setSearch('');
    setRole('');
    setStatus('');
    setPage(1);
    setSelectedIds([]);
  }, []);

  const storeOptions = useMemo(
    () => stores.map((s) => ({ value: String(s.id), label: s.name })),
    [stores]
  );

  function updateField(field, value) {
    setForm((f) => ({
      ...f,
      [field]: value,
      ...(field === 'role' && value !== 'store-manager' ? { storeId: '' } : null),
    }));
    setFormErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  const openAddModal = useCallback(() => {
    setEditingUser(null);
    setForm({ ...EMPTY_FORM });
    setFormErrors({});
    setFormOpen(true);
  }, []);

  const openEditModal = useCallback((user) => {
    setEditingUser(user);
    setForm({
      ...EMPTY_FORM,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      role: user.roleKey,
      storeId: user.storeId ? String(user.storeId) : '',
      status: user.statusKey,
    });
    setFormErrors({});
    setFormOpen(true);
  }, []);

  function closeFormModal() {
    if (isSaving) return;
    setFormOpen(false);
    setEditingUser(null);
    setFormErrors({});
  }

  async function handleSaveUser(event) {
    event?.preventDefault();
    const isNew = editingUser === null;
    const errors = validateUserForm(form, { withPassword: isNew });
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const fields = userFields(form);
    setIsSaving(true);
    try {
      if (isNew) {
        await createUser({
          ...fields,
          password: form.password,
          password_confirmation: form.passwordConfirmation,
        });
        showToast({ message: <>تمت إضافة المستخدم <bdi>{fields.first_name} {fields.last_name}</bdi></>, type: 'success' });
      } else {
        await updateUser(editingUser.id, fields);
        showToast({ message: 'تم حفظ تعديلات المستخدم', type: 'success' });
      }
      setFormOpen(false);
      setEditingUser(null);
      reload();
    } catch (error) {
      console.error(
        `UserManagementPage.handleSaveUser: ${isNew ? 'create' : `update ${editingUser.id}`} failed`,
        error,
      );
      setFormErrors(serverFieldErrors(error, SERVER_FIELD, SERVER_MESSAGES));
      showToast({
        message: describeApiError(error, isNew ? 'تعذّرت إضافة المستخدم' : 'تعذّر حفظ التعديلات'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  }

  const handleToggleStatus = useCallback(async (user) => {
    const nextStatus = user.statusKey === 'active' ? 'disabled' : 'active';
    try {
      await updateUserStatus(user.id, nextStatus);
      showToast({
        message: nextStatus === 'active'
          ? <>تم تفعيل حساب <bdi>{user.fullName}</bdi></>
          : <>تم تعطيل حساب <bdi>{user.fullName}</bdi></>,
        type: 'success',
      });
      reload();
    } catch (error) {
      console.error(`UserManagementPage.handleToggleStatus: user ${user.id}`, error);
      showToast({ message: describeApiError(error, 'تعذّر تغيير حالة الحساب'), type: 'error' });
    }
  }, [reload, showToast]);

  const openResetPasswordModal = useCallback((user) => {
    setResetUser(user);
    setResetForm({ ...EMPTY_RESET });
    setResetErrors({});
  }, []);

  async function handleResetPassword(event) {
    event?.preventDefault();
    const errors = {};
    if (resetForm.password.length < 8) errors.password = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل';
    if (resetForm.password !== resetForm.passwordConfirmation) {
      errors.passwordConfirmation = 'كلمتا المرور غير متطابقتين';
    }
    setResetErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsResetting(true);
    try {
      await resetUserPassword(resetUser.id, resetForm.password, resetForm.passwordConfirmation);
      showToast({ message: <>تم تعيين كلمة مرور جديدة لـ <bdi>{resetUser.fullName}</bdi></>, type: 'success' });
      setResetUser(null);
    } catch (error) {
      console.error(`UserManagementPage.handleResetPassword: user ${resetUser.id}`, error);
      setResetErrors(serverFieldErrors(error, { password: 'password' }, SERVER_MESSAGES));
      showToast({ message: describeApiError(error, 'تعذّرت إعادة تعيين كلمة المرور'), type: 'error' });
    } finally {
      setIsResetting(false);
    }
  }

  async function handleBulkStatus(status) {
    const selected = new Set(selectedIds);
    const targets = users.filter((u) => selected.has(u.id) && u.statusKey !== status);
    const results = await Promise.allSettled(targets.map((u) => updateUserStatus(u.id, status)));
    const failed = results.filter((r) => r.status === 'rejected');
    failed.forEach((r) => console.error('UserManagementPage.handleBulkStatus: update failed', r.reason));
    showToast({
      message: failed.length > 0
        ? `تعذّر تحديث ${toLatinNum(failed.length)} من ${toLatinNum(targets.length)} حسابات`
        : `تم تحديث ${toLatinNum(targets.length)} حسابات`,
      type: failed.length > 0 ? 'error' : 'success',
    });
    setSelectedIds([]);
    reload();
  }

  const headers = useMemo(() => [
    {
      key: 'user',
      label: 'المستخدم',
      render: (_, row) => (
        <div className={styles.userCell}>
          <div className={styles.avatar}>{row.firstName?.[0]}{row.lastName?.[0]}</div>
          <div>
            <div className={styles.userName}><bdi>{row.fullName}</bdi></div>
            <div className={styles.userEmail}><bdi dir="ltr">{row.email}</bdi></div>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'الدور',
      render: (val, row) => <Badge text={val} variant={ROLE_VARIANT[row.roleKey] || 'default'} />,
    },
    {
      key: 'store',
      label: 'المتجر',
      render: (val) => val ? <bdi>{val}</bdi> : '—',
    },
    {
      key: 'status',
      label: 'الحالة',
      render: (val, row) => <Badge text={val} variant={STATUS_VARIANT[row.statusKey] || 'default'} />,
    },
    {
      key: 'registeredAt',
      label: 'تاريخ التسجيل',
      render: (val) => formatDate(val),
    },
    {
      key: 'lastActive',
      label: 'آخر نشاط',
      render: (val) => relativeTime(val),
    },
    {
      key: 'actions',
      label: 'إجراءات',
      render: (_, row) => (
        <ActionMenu
          actions={[
            { label: 'عرض', icon: Eye, onClick: () => setViewUser(row) },
            { label: 'تعديل', icon: Pencil, onClick: () => openEditModal(row) },
            { label: 'إعادة تعيين كلمة المرور', icon: KeyRound, onClick: () => openResetPasswordModal(row) },
            row.statusKey === 'active'
              ? { label: 'تعطيل الحساب', icon: XCircle, danger: true, onClick: () => handleToggleStatus(row) }
              : { label: 'تفعيل الحساب', icon: CheckCircle, onClick: () => handleToggleStatus(row) },
          ]}
        />
      ),
    },
  ], [openEditModal, openResetPasswordModal, handleToggleStatus]);

  const isNew = editingUser === null;

  return (
    <div className={`${styles.page} page-enter`}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <div className={styles.headerTitleGroup}>
          <div className={styles.headerIcon}>
            <Users size={32} strokeWidth={2} />
          </div>
          <div className={styles.headerTitle}>
            <h1 className={styles.pageTitle}>إدارة المستخدمين</h1>
            <p className={styles.pageSubtitle}>إدارة الصلاحيات، الأدوار، وحالات حسابات المستخدمين والمدراء.</p>
          </div>
        </div>
        <Button icon={UserPlus} onClick={openAddModal} disabled={Boolean(loadError) || isLoading}>
          إضافة مستخدم جديد
        </Button>
      </div>

      {/* Stats */}
      <div className={styles.statsRow}>
        <StatCard icon={Users}       label="إجمالي المستخدمين" value={toLatinNum(stats.total)}     color="blue" />
        <StatCard icon={Shield}      label="مشرفون"            value={toLatinNum(stats.admins)}    color="red" />
        <StatCard icon={Store}       label="مدراء متاجر"       value={toLatinNum(stats.managers)}  color="gold" />
        <StatCard icon={ShoppingBag} label="عملاء"             value={toLatinNum(stats.customers)} color="green" />
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={[
          {
            type: 'search',
            placeholder: 'بحث بالاسم أو البريد الإلكتروني...',
            value: search,
            onChange: (v) => { setSearch(v); setPage(1); },
          },
          {
            type: 'select',
            label: 'الدور',
            placeholder: 'الكل',
            value: roleFilter,
            onChange: (v) => { setRole(v); setPage(1); },
            options: ROLE_OPTIONS,
          },
          {
            type: 'select',
            label: 'الحالة',
            placeholder: 'الكل',
            value: statusFilter,
            onChange: (v) => { setStatus(v); setPage(1); },
            options: STATUS_OPTIONS,
          },
        ]}
        onReset={resetFilters}
        activeCount={[search, roleFilter, statusFilter].filter(Boolean).length}
      />

      {/* Bulk Actions Bar */}
      {selectedIds.length > 0 ? (
        <div className={`${styles.bulkActions} slideInDown`}>
          <div className={styles.bulkInfo}>
            <span className={styles.bulkCount}>{toLatinNum(selectedIds.length)}</span>
            <span>مستخدمين مختارين</span>
          </div>
          <div className={styles.bulkButtons}>
            <Button variant="ghost" size="sm" icon={CheckCircle} onClick={() => handleBulkStatus('active')}>تفعيل</Button>
            <Button variant="ghost" size="sm" icon={XCircle} onClick={() => handleBulkStatus('disabled')}>تعطيل</Button>
            <div className={styles.bulkDivider} />
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>إلغاء التحديد</Button>
          </div>
        </div>
      ) : null}

      {/* Table */}
      <div className={styles.tableCard}>
        {loadError ? (
          <div role="alert">
            <EmptyState
              icon={AlertTriangle}
              title="تعذّر تحميل المستخدمين"
              description={describeApiError(loadError)}
              actionLabel="إعادة المحاولة"
              onAction={reload}
            />
          </div>
        ) : (
          <DataTable
            headers={headers}
            rows={pagedRows}
            selectable
            selected={selectedIds}
            onSelectChange={setSelectedIds}
            loading={isLoading}
            emptyState={
              users.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="لا يوجد مستخدمون بعد"
                  description="أضف أول مستخدم ليظهر هنا."
                  actionLabel="إضافة مستخدم"
                  onAction={openAddModal}
                />
              ) : (
                <EmptyState
                  icon={Users}
                  title="لا توجد نتائج"
                  description="لا يوجد مستخدم يطابق البحث أو التصفية."
                />
              )
            }
            pagination={{
              page,
              pageSize,
              total: filteredRows.length,
              onPageChange: setPage,
              onPageSizeChange: (s) => { setPageSize(s); setPage(1); },
            }}
          />
        )}
      </div>

      {/* Add / Edit User Modal */}
      <Modal
        isOpen={formOpen}
        onClose={closeFormModal}
        title={isNew ? 'إضافة مستخدم جديد' : 'تعديل بيانات المستخدم'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={closeFormModal} disabled={isSaving}>إلغاء</Button>
            <Button type="submit" form="user-form" loading={isSaving}>
              {isNew ? 'إنشاء المستخدم' : 'حفظ التعديلات'}
            </Button>
          </>
        }
      >
        <form id="user-form" className={styles.formGrid} onSubmit={handleSaveUser} noValidate>
          <InputField
            label="الاسم الأول"
            placeholder="أدخل الاسم الأول"
            value={form.firstName}
            onChange={(e) => updateField('firstName', e.target.value)}
            error={formErrors.firstName}
            required
          />
          <InputField
            label="اسم العائلة"
            placeholder="أدخل اسم العائلة"
            value={form.lastName}
            onChange={(e) => updateField('lastName', e.target.value)}
            error={formErrors.lastName}
            required
          />
          <div className={styles.formFull}>
            <InputField
              label="البريد الإلكتروني"
              type="email"
              placeholder="example@email.com"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              error={formErrors.email}
              required
            />
          </div>
          <div className={styles.formFull}>
            <InputField
              label="رقم الهاتف"
              type="tel"
              placeholder="اختياري"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              error={formErrors.phone}
            />
          </div>
          {isNew ? (
            <>
              <InputField
                label="كلمة المرور"
                type="password"
                placeholder="8 أحرف على الأقل"
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                error={formErrors.password}
                autoComplete="new-password"
                required
              />
              <InputField
                label="تأكيد كلمة المرور"
                type="password"
                placeholder="أعد إدخال كلمة المرور"
                value={form.passwordConfirmation}
                onChange={(e) => updateField('passwordConfirmation', e.target.value)}
                error={formErrors.passwordConfirmation}
                autoComplete="new-password"
                required
              />
            </>
          ) : null}
          <SelectField
            label="الدور"
            placeholder="اختر الدور"
            value={form.role}
            onChange={(e) => updateField('role', e.target.value)}
            options={ROLE_OPTIONS}
            error={formErrors.role}
            required
          />
          {form.role === 'store-manager' ? (
            <SelectField
              label="المتجر"
              placeholder="بدون متجر"
              value={form.storeId}
              onChange={(e) => updateField('storeId', e.target.value)}
              options={storeOptions}
              error={formErrors.storeId}
            />
          ) : form.role === 'online-manager' ? (
            <p className={styles.helperText} role="status">
              سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.
            </p>
          ) : null}
          <SelectField
            label="الحالة"
            value={form.status}
            onChange={(e) => updateField('status', e.target.value)}
            options={STATUS_OPTIONS}
            error={formErrors.status}
          />
        </form>
      </Modal>

      {/* View User Modal */}
      <Modal
        isOpen={viewUser !== null}
        onClose={() => setViewUser(null)}
        title={customerEnglish ? 'Customer profile' : 'عرض بيانات المستخدم'}
        size="md"
        footer={<Button variant="ghost" onClick={() => setViewUser(null)}>{customerEnglish ? 'Close' : 'إغلاق'}</Button>}
      >
        {viewUser ? (
          <div className={styles.viewUserContent}>
            <div className={styles.viewUserHeader}>
              <div className={styles.avatar}>
                {viewUser.firstName?.[0]}{viewUser.lastName?.[0]}
              </div>
              <div>
                <div className={styles.userName}><bdi>{viewUser.fullName}</bdi></div>
                <div className={styles.userEmail}><bdi dir="ltr">{viewUser.email}</bdi></div>
              </div>
            </div>

            {preview && viewUser.roleKey === 'customers' && <Suspense fallback={null}>
              <CustomerCount email={viewUser.email} query={navigationOptions} change={onFilterChange}/>
            </Suspense>}
            <div className={styles.viewUserGrid}>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'Role' : 'الدور'}</span>
                <Badge text={customerEnglish ? 'Customer' : viewUser.role} variant={ROLE_VARIANT[viewUser.roleKey] || 'default'} />
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'Status' : 'الحالة'}</span>
                <Badge text={customerEnglish ? (viewUser.statusKey === 'active' ? 'Active' : 'Disabled') : viewUser.status} variant={STATUS_VARIANT[viewUser.statusKey] || 'default'} />
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'Store' : 'المتجر'}</span>
                <span className={styles.viewUserValue}><bdi>{viewUser.store || '—'}</bdi></span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'Phone' : 'رقم الهاتف'}</span>
                <span className={styles.viewUserValue}><bdi dir="ltr">{viewUser.phone || '—'}</bdi></span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'Registered' : 'تاريخ التسجيل'}</span>
                <span className={styles.viewUserValue}>{formatDate(viewUser.registeredAt)}</span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'Last active' : 'آخر نشاط'}</span>
                <span className={styles.viewUserValue}>{customerEnglish ? formatDate(viewUser.lastActive) : relativeTime(viewUser.lastActive)}</span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{customerEnglish ? 'User ID' : 'معرف المستخدم'}</span>
                <span className={styles.viewUserValue}>{toLatinNum(viewUser.id)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={resetUser !== null}
        onClose={() => { if (!isResetting) setResetUser(null); }}
        title="إعادة تعيين كلمة المرور"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetUser(null)} disabled={isResetting}>إلغاء</Button>
            <Button type="submit" form="reset-password-form" icon={KeyRound} loading={isResetting}>
              إعادة التعيين
            </Button>
          </>
        }
      >
        {resetUser ? (
          <form id="reset-password-form" className={styles.formGrid} onSubmit={handleResetPassword} noValidate>
            <div className={styles.formFull}>
              <p className={styles.resetNotice}>
                ستُستبدل كلمة مرور{' '}
                <strong><bdi>{resetUser.fullName}</bdi></strong>
                {' '}(<bdi dir="ltr">{resetUser.email}</bdi>) بكلمة المرور الجديدة، فأبلغه بها بنفسك
              </p>
            </div>
            <div className={styles.formFull}>
              <InputField
                label="كلمة المرور الجديدة"
                type="password"
                placeholder="8 أحرف على الأقل"
                value={resetForm.password}
                onChange={(e) => setResetForm((f) => ({ ...f, password: e.target.value }))}
                error={resetErrors.password}
                autoComplete="new-password"
                required
              />
            </div>
            <div className={styles.formFull}>
              <InputField
                label="تأكيد كلمة المرور"
                type="password"
                placeholder="أعد إدخال كلمة المرور"
                value={resetForm.passwordConfirmation}
                onChange={(e) => setResetForm((f) => ({ ...f, passwordConfirmation: e.target.value }))}
                error={resetErrors.passwordConfirmation}
                autoComplete="new-password"
                required
              />
            </div>
          </form>
        ) : null}
      </Modal>

    </div>
  );
}
