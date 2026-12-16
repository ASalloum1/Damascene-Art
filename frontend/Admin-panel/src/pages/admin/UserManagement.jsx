import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import wb from '../../../../shared/DailyWorkbench.module.css';
import { useManagementPrototype } from './useManagementPrototype.js';
import { DirectoryHead, FilterChips, ManagementHeader, PrototypeSwitcher, RecordDetails, RecordLink } from './ManagementPrototype.jsx';
import layout from './ManagementPrototype.module.css';
import { useState, useMemo, useCallback, useEffect } from 'react';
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
  fetchStores,
  fetchUsers,
  resetUserPassword,
  serverFieldErrors,
  updateUser,
  updateUserStatus,
} from '../../api/adminApi.js';
import { formatDate, relativeTime, toLatinNum } from '../../utils/formatters.js';
import styles from './UserManagement.module.css';

const roles = {
  admin: ['مدير المتاجر', 'Stores Manager'],
  'store-manager': ['مدير متجر', 'Store manager'],
  'online-manager': ['مدير المتجر الإلكتروني', 'Online manager'],
  customers: ['عميل', 'Customer'],
};

function activity(value, en) {
  if (!en) return relativeTime(value);
  if (!value) return '—';
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (minutes < 1) return 'Now';
  if (minutes >= 2880 || !Number.isFinite(minutes)) return formatDate(value);
  if (minutes >= 1440) return 'Yesterday';
  return new Intl.RelativeTimeFormat('en').format(
    minutes < 60 ? -minutes : -Math.floor(minutes / 60), minutes < 60 ? 'minute' : 'hour'
  );
}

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

const serverMessages = (en) => ({
  ...Object.fromEntries(Object.keys(SERVER_FIELD).map(key => [key, en ? 'Check this value' : 'القيمة غير مقبولة، راجعها'])),
  email: (text) =>
    /taken/i.test(text) ? (en ? 'This email is already in use' : 'هذا البريد مستخدم لحساب آخر') : (en ? 'Enter a valid email address' : 'أدخل بريدًا إلكترونيًا صالحًا'),
  password: (text) =>
    /confirm/i.test(text)
      ? (en ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين')
      : (en ? 'Use at least 8 characters' : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'),
  store_id: (en ? 'The selected store no longer exists' : 'المتجر المختار غير موجود'),
});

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

function validateUserForm(form, { withPassword }, en) {
  const errors = {};
  if (!form.firstName.trim()) errors.firstName = (en ? 'Enter first name' : 'أدخل الاسم الأول');
  if (!form.lastName.trim()) errors.lastName = (en ? 'Enter last name' : 'أدخل اسم العائلة');
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = (en ? 'Enter a valid email address' : 'أدخل بريدًا إلكترونيًا صالحًا');
  if (!form.role) errors.role = (en ? 'Select a role' : 'اختر الدور');
  if (withPassword) {
    if (form.password.length < 8) errors.password = (en ? 'Use at least 8 characters' : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
    if (form.password !== form.passwordConfirmation) {
      errors.passwordConfirmation = (en ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين');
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

export default function UserManagementPage() {
  const { showToast } = useToast();
  const { en, lang, variant, original, pageProps, dialogProps, switcher } = useManagementPrototype(styles.page);
  const statuses = [
    { value: 'active', label: en ? 'Active' : 'نشط' },
    { value: 'disabled', label: en ? 'Disabled' : 'معطّل' },
  ];
  const roleOptions = Object.entries(roles).map(([value, labels]) => ({ value, label: labels[Number(en)] }));
  const roleOf = user => roles[user.roleKey]?.[Number(en)] ?? user.role;
  const statusOf = user => statuses.find(item => item.value === user.statusKey)?.label ?? user.status;
  const storeOf = user => user.store && user.roleKey === 'online-manager' && en ? 'Online Store' : user.store;
  const [recordId, setRecordId] = useState(null);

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
  const [resetUser, setResetUser]     = useState(null);
  const [resetForm, setResetForm]     = useState({ ...EMPTY_RESET });
  const [resetErrors, setResetErrors] = useState({});
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    Promise.all([fetchUsers({}, options), fetchStores(options)])
      .then(([usersData, storesData]) => {
        setUsers((usersData?.users || []).map(toRow));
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
  }, [reloadKey]);

  const reload = useCallback(() => {
    setSelectedIds([]);
    setLoadError(null);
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

  const matchingUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter(user =>
      (!statusFilter || user.statusKey === statusFilter) &&
      (!term || user.fullName.toLowerCase().includes(term) || user.email.toLowerCase().includes(term))
    );
  }, [users, search, statusFilter]);

  const filteredRows = useMemo(() =>
    roleFilter ? matchingUsers.filter(user => user.roleKey === roleFilter) : matchingUsers,
    [matchingUsers, roleFilter]
  );

  const visiblePage = Math.min(page, Math.ceil(filteredRows.length / pageSize) || 1);
  const pagedRows = useMemo(() =>
    filteredRows.slice((visiblePage - 1) * pageSize, visiblePage * pageSize),
    [filteredRows, visiblePage, pageSize]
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
    const errors = validateUserForm(form, { withPassword: isNew }, en);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      const field = event.currentTarget.elements.namedItem(Object.keys(errors)[0]);
      field?.focus();
      return;
    }

    const fields = userFields(form);
    setIsSaving(true);
    try {
      if (isNew) {
        await createUser({
          ...fields,
          password: form.password,
          password_confirmation: form.passwordConfirmation,
        });
        showToast({ message: <>{en ? 'User added' : 'تمت إضافة المستخدم'} <bdi>{fields.first_name} {fields.last_name}</bdi></>, type: 'success' });
      } else {
        await updateUser(editingUser.id, fields);
        showToast({ message: (en ? 'User changes saved' : 'تم حفظ تعديلات المستخدم'), type: 'success' });
      }
      setFormOpen(false);
      setEditingUser(null);
      reload();
    } catch (error) {
      console.error(
        `UserManagementPage.handleSaveUser: ${isNew ? 'create' : `update ${editingUser.id}`} failed`,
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

  const handleToggleStatus = useCallback(async (user) => {
    const nextStatus = user.statusKey === 'active' ? 'disabled' : 'active';
    try {
      await updateUserStatus(user.id, nextStatus);
      showToast({
        message: nextStatus === 'active'
          ? <>{en ? 'Account enabled for' : 'تم تفعيل حساب'} <bdi>{user.fullName}</bdi></>
          : <>{en ? 'Account disabled for' : 'تم تعطيل حساب'} <bdi>{user.fullName}</bdi></>,
        type: 'success',
      });
      reload();
    } catch (error) {
      console.error(`UserManagementPage.handleToggleStatus: user ${user.id}`, error);
      showToast({ message: apiErrorMessage(error, { lang }), type: 'error' });
    }
  }, [reload, showToast, en, lang]);

  const openResetPasswordModal = useCallback((user) => {
    setResetUser(user);
    setResetForm({ ...EMPTY_RESET });
    setResetErrors({});
  }, []);

  async function handleResetPassword(event) {
    event?.preventDefault();
    const errors = {};
    if (resetForm.password.length < 8) errors.password = (en ? 'Use at least 8 characters' : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
    if (resetForm.password !== resetForm.passwordConfirmation) {
      errors.passwordConfirmation = (en ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين');
    }
    setResetErrors(errors);
    if (Object.keys(errors).length > 0) {
      const field = event.currentTarget.elements.namedItem(Object.keys(errors)[0]);
      field?.focus();
      return;
    }

    setIsResetting(true);
    try {
      await resetUserPassword(resetUser.id, resetForm.password, resetForm.passwordConfirmation);
      showToast({ message: <>{en ? 'Password reset for' : 'تم تعيين كلمة مرور جديدة لـ'} <bdi>{resetUser.fullName}</bdi></>, type: 'success' });
      setResetUser(null);
    } catch (error) {
      console.error(`UserManagementPage.handleResetPassword: user ${resetUser.id}`, error);
      setResetErrors(serverFieldErrors(error, { password: 'password' }, serverMessages(en)));
      showToast({ message: apiErrorMessage(error, { lang }), type: 'error' });
    } finally {
      setIsResetting(false);
    }
  }

  async function handleBulkStatus(status) {
    const selected = new Set(selectedIds);
    const targets = filteredRows.filter((u) => selected.has(u.id) && u.statusKey !== status);
    const results = await Promise.allSettled(targets.map((u) => updateUserStatus(u.id, status)));
    const failed = results.filter((r) => r.status === 'rejected');
    failed.forEach((r) => console.error('UserManagementPage.handleBulkStatus: update failed', r.reason));
    showToast({
      message: failed.length > 0
        ? en ? `Could not update ${failed.length} of ${targets.length} accounts` : `تعذّر تحديث ${toLatinNum(failed.length)} من ${toLatinNum(targets.length)} حسابات`
        : en ? `Accounts updated: ${targets.length}` : `تم تحديث ${toLatinNum(targets.length)} حسابات`,
      type: failed.length > 0 ? 'error' : 'success',
    });
    setSelectedIds([]);
    reload();
  }

  const current = pagedRows.find(row => row.id === recordId) ?? pagedRows[0];
  const headers = [
    {
      key: 'user',
      label: en ? 'User' : 'المستخدم',
      render: (_, row) => (
        <span className={styles.userCell}>
          <span className={styles.avatar} aria-hidden="true">{row.firstName?.[0]}{row.lastName?.[0]}</span>
          <span>
            <span data-name className={styles.userName}><bdi>{row.fullName}</bdi></span>
            <span className={styles.userEmail}><bdi dir="ltr">{row.email}</bdi></span>
          </span>
        </span>
      ),
    },
    {
      key: 'role',
      label: en ? 'Role' : 'الدور',
      render: (_, row) => <Badge text={roleOf(row)} variant={ROLE_VARIANT[row.roleKey] || 'default'} />,
    },
    {
      key: 'store',
      label: en ? 'Store' : 'المتجر',
      render: (_, row) => storeOf(row) ? <bdi>{storeOf(row)}</bdi> : '—',
    },
    {
      key: 'status',
      label: en ? 'Status' : 'الحالة',
      render: (_, row) => <Badge text={statusOf(row)} variant={STATUS_VARIANT[row.statusKey] || 'default'} />,
    },
    {
      key: 'registeredAt',
      label: en ? 'Registered' : 'تاريخ التسجيل',
      render: (val) => formatDate(val),
    },
    {
      key: 'lastActive',
      label: en ? 'Last active' : 'آخر نشاط',
      render: (val) => activity(val, en),
    },
    {
      key: 'actions',
      label: en ? 'Actions' : 'إجراءات',
      render: (_, row) => (
        <ActionMenu
          label={en ? `Actions for ${row.fullName}` : `خيارات ${row.fullName}`}
          actions={[
            { label: en ? 'View' : 'عرض', icon: Eye, onClick: () => setViewUser(row) },
            ...(original ? [{ label: en ? 'Edit' : 'تعديل', icon: Pencil, onClick: () => openEditModal(row) }] : []),
            { label: en ? 'Reset password' : 'إعادة تعيين كلمة المرور', icon: KeyRound, onClick: () => openResetPasswordModal(row) },
            row.statusKey === 'active'
              ? { label: en ? 'Disable account' : 'تعطيل الحساب', icon: XCircle, danger: true, onClick: () => handleToggleStatus(row) }
              : { label: en ? 'Enable account' : 'تفعيل الحساب', icon: CheckCircle, onClick: () => handleToggleStatus(row) },
          ]}
        />
      ),
    },
  ];

  const isNew = editingUser === null;

  const [identity, role, store, status, registered, lastActive, actions] = headers;
  const columns = variant === 'c' ? [
    {
      ...identity,
      render: (_, row) => (
        <RecordLink active={current?.id === row.id} onSelect={() => setRecordId(row.id)}>
          {identity.render(null, row)}
        </RecordLink>
      ),
    },
    role, status,
  ] : variant === 'b' ? [
    identity,
    {
      ...role,
      render: (_, row) => (
        <div className={layout.lines}>
          {role.render(null, row)}
          {storeOf(row) && <bdi>{storeOf(row)}</bdi>}
        </div>
      ),
    },
    status, registered, lastActive,
    {
      ...actions,
      render: (_, row) => (
        <div className={layout.inline}>
          <button className={`${wb.secondaryBtn} ${wb.smallBtn}`} onClick={() => openEditModal(row)}>
            <Pencil size={14} />{en ? 'Edit' : 'تعديل'}
          </button>
          {actions.render(null, row)}
        </div>
      ),
    },
  ] : headers;

  const bulkActions = selectedIds.length > 0 ? (
    <div data-bulk className={`${styles.bulkActions} slideInDown`}>
      <div className={styles.bulkInfo}>
        <span className={styles.bulkCount}>{toLatinNum(selectedIds.length)}</span>
        <span>{en ? 'selected' : 'مستخدمين مختارين'}</span>
      </div>
      <div className={styles.bulkButtons}>
        <Button variant="ghost" size="sm" icon={CheckCircle} onClick={() => handleBulkStatus('active')}>{en ? 'Enable' : 'تفعيل'}</Button>
        <Button variant="ghost" size="sm" icon={XCircle} onClick={() => handleBulkStatus('disabled')}>{en ? 'Disable' : 'تعطيل'}</Button>
        <div className={styles.bulkDivider} />
        <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>{en ? 'Clear selection' : 'إلغاء التحديد'}</Button>
      </div>
    </div>
  ) : null;
  const table = loadError ? (
    <div role="alert" className={layout.feedback}>
      <EmptyState
        icon={AlertTriangle}
        title={en ? 'Could not load users' : 'تعذّر تحميل المستخدمين'}
        description={apiErrorMessage(loadError, { lang })}
        actionLabel={en ? 'Retry' : 'إعادة المحاولة'}
        onAction={reload}
      />
    </div>
  ) : (
    <DataTable
      lang={lang}
      headers={columns}
      rows={pagedRows}
      selectable
      selected={selectedIds}
      onSelectChange={setSelectedIds}
      loading={isLoading}
      emptyState={
        users.length === 0 ? (
          <EmptyState
            icon={Users}
            title={en ? 'No users yet' : 'لا يوجد مستخدمون بعد'}
            description={en ? 'Add your first user to get started.' : 'أضف أول مستخدم ليظهر هنا.'}
            actionLabel={en ? 'Add user' : 'إضافة مستخدم'}
            onAction={openAddModal}
          />
        ) : (
          <EmptyState
            icon={Users}
            title={en ? 'No results' : 'لا توجد نتائج'}
            description={en ? 'Try another name or email, or clear the filters.' : 'جرّب اسماً أو بريداً آخر، أو امسح الفلاتر.'}
          />
        )
      }
      pagination={{
        page: visiblePage,
        pageSize,
        total: filteredRows.length,
        onPageChange: setPage,
        onPageSizeChange: (s) => { setPageSize(s); setPage(1); },
      }}
    />
  );
  const roleCounts = [{ value: '', label: en ? 'All' : 'الكل' }, ...roleOptions].map(option => ({
    ...option,
    count: isLoading || loadError ? '—' : toLatinNum(matchingUsers.filter(u => !option.value || u.roleKey === option.value).length),
  }));
  function changeFilter(setValue, value) {
    setValue(value);
    setPage(1);
    setSelectedIds([]);
  }
  function onSearch(value) {
    if (value !== search) changeFilter(setSearch, value);
  }
  const filterRole = value => changeFilter(setRole, value);
  const filterStatus = value => changeFilter(setStatus, value);
  const searchLabel = en ? 'Search by name or email…' : 'بحث بالاسم أو البريد…';
  const statusSelect = (
    <SelectField ariaLabel={status.label} options={statuses} value={statusFilter}
      placeholder={en ? 'All statuses' : 'كل الحالات'} onChange={event => filterStatus(event.target.value)} />
  );

  return (
    <div {...pageProps}>
      {original ? (
        <>
          {/* Header */}
          <div className={styles.pageHeader}>
            <div className={styles.headerTitleGroup}>
              <div className={styles.headerIcon}>
                <Users size={32} strokeWidth={2} />
              </div>
              <div className={styles.headerTitle}>
                <h1 className={styles.pageTitle}>{en ? 'User management' : 'إدارة المستخدمين'}</h1>
                <p className={styles.pageSubtitle}>{en ? 'Manage user roles, store assignments and account access.' : 'إدارة الصلاحيات، الأدوار، وحالات حسابات المستخدمين والمدراء.'}</p>
              </div>
            </div>
            <Button icon={UserPlus} onClick={openAddModal} disabled={Boolean(loadError) || isLoading}>
              {en ? 'Add user' : 'إضافة مستخدم جديد'}
            </Button>
          </div>

          {/* Stats */}
          <div className={styles.statsRow}>
            <StatCard icon={Users}       label={en ? 'Total users' : 'إجمالي المستخدمين'} value={isLoading || loadError ? '—' : toLatinNum(stats.total)}     color="blue" />
            <StatCard icon={Shield}      label={en ? 'Stores Managers' : 'مديرو المتاجر'}            value={isLoading || loadError ? '—' : toLatinNum(stats.admins)}    color="red" />
            <StatCard icon={Store}       label={en ? 'Store and online managers' : 'مديرو الفروع والأونلاين'}       value={isLoading || loadError ? '—' : toLatinNum(stats.managers)}  color="gold" />
            <StatCard icon={ShoppingBag} label={en ? 'Customers' : 'عملاء'}             value={isLoading || loadError ? '—' : toLatinNum(stats.customers)} color="green" />
          </div>

          {/* Filter Bar */}
          <FilterBar
            className={styles.filters}
            lang={lang}
            filters={[
              {
                type: 'search',
                placeholder: searchLabel,
                value: search,
                onChange: onSearch,
              },
              {
                type: 'select',
                label: en ? 'Role' : 'الدور',
                placeholder: (en ? 'All' : 'الكل'),
                value: roleFilter,
                onChange: filterRole,
                options: roleOptions,
              },
              {
                type: 'select',
                label: en ? 'Status' : 'الحالة',
                placeholder: (en ? 'All' : 'الكل'),
                value: statusFilter,
                onChange: filterStatus,
                options: statuses,
              },
            ]}
            onReset={resetFilters}
            activeCount={[search, roleFilter, statusFilter].filter(Boolean).length}
          />
          {bulkActions}
          <div className={styles.tableCard} aria-busy={isLoading}>{table}</div>
        </>
      ) : (
        <>
          <ManagementHeader icon={Users} title={en ? 'User management' : 'إدارة المستخدمين'}
            subtitle={en ? 'Manage roles, store assignments and account access.' : 'إدارة الأدوار وربط الحسابات بالمتاجر والتحكّم بالوصول.'}
            action={en ? 'Add user' : 'إضافة مستخدم جديد'} addIcon={UserPlus} onAdd={openAddModal}
            disabled={Boolean(loadError) || isLoading} />
          {bulkActions}
          <div className={variant === 'c' ? layout.split : layout.comparison}>
            <section className={wb.panel} aria-busy={isLoading}>
              <DirectoryHead lang={lang} title={en ? 'Users' : 'المستخدمون'} search={search}
                onSearch={onSearch} placeholder={searchLabel}>
                <div className={layout.filters}>
                  {variant === 'c' && (
                    <SelectField ariaLabel={role.label} options={roleCounts.slice(1).map(item => ({ ...item, label: `${item.label} (${item.count})` }))} value={roleFilter}
                      placeholder={en ? 'All roles' : 'كل الأدوار'} onChange={e => filterRole(e.target.value)} />
                  )}
                  {statusSelect}
                  <button className={`${wb.secondaryBtn} ${wb.smallBtn}`} onClick={resetFilters}>
                    {en ? 'Reset' : 'مسح الفلاتر'}
                  </button>
                </div>
              </DirectoryHead>
              {variant === 'b' && (
                <div className={layout.chips}>
                  <FilterChips label={role.label} options={roleCounts} value={roleFilter} onChange={filterRole} />
                </div>
              )}
              {table}
            </section>
            {variant === 'c' && current && !isLoading && !loadError && (
              <RecordDetails title={<bdi>{current.fullName}</bdi>} badge={status.render(null, current)}
                entries={[
                  [role.label, roleOf(current)],
                  [store.label, <bdi>{storeOf(current) || '—'}</bdi>],
                  [en ? 'Email' : 'البريد الإلكتروني', <bdi dir="ltr">{current.email}</bdi>],
                  [en ? 'Phone' : 'رقم الهاتف', <bdi dir="ltr">{current.phone || '—'}</bdi>],
                  [registered.label, formatDate(current.registeredAt)],
                  [lastActive.label, activity(current.lastActive, en)],
                  [en ? 'User ID' : 'معرف المستخدم', toLatinNum(current.id)],
                ]}>
                <button className={wb.secondaryBtn} onClick={() => openEditModal(current)}>
                  <Pencil size={16} />{en ? 'Edit user' : 'تعديل بيانات المستخدم'}
                </button>
                {actions.render(null, current)}
              </RecordDetails>
            )}
          </div>
        </>
      )}

      {import.meta.env.DEV && <PrototypeSwitcher {...switcher} />}

      {/* Add / Edit User Modal */}
      <Modal
        isOpen={formOpen}
        onClose={closeFormModal}
        title={isNew ? (en ? 'Add user' : 'إضافة مستخدم جديد') : (en ? 'Edit user' : 'تعديل بيانات المستخدم')}
        {...dialogProps}
        footer={
          <>
            <Button variant="ghost" onClick={closeFormModal} disabled={isSaving}>{en ? 'Cancel' : 'إلغاء'}</Button>
            <Button type="submit" form="user-form" loading={isSaving}>
              {isNew ? (en ? 'Create user' : 'إنشاء المستخدم') : (en ? 'Save changes' : 'حفظ التعديلات')}
            </Button>
          </>
        }
      >
        <form id="user-form" className={styles.formGrid} onSubmit={handleSaveUser} noValidate>
          <InputField
            label={en ? 'First name' : 'الاسم الأول'}
            placeholder={en ? 'Enter first name' : 'أدخل الاسم الأول'}
            name="firstName"
            value={form.firstName}
            onChange={(e) => updateField('firstName', e.target.value)}
            error={formErrors.firstName}
            required
          />
          <InputField
            label={en ? 'Last name' : 'اسم العائلة'}
            placeholder={en ? 'Enter last name' : 'أدخل اسم العائلة'}
            name="lastName"
            value={form.lastName}
            onChange={(e) => updateField('lastName', e.target.value)}
            error={formErrors.lastName}
            required
          />
          <div className={styles.formFull}>
            <InputField
              label={en ? 'Email' : 'البريد الإلكتروني'}
              type="email" spellCheck={false}
              placeholder="example@email.com"
              name="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              error={formErrors.email}
              required
            />
          </div>
          <div className={styles.formFull}>
            <InputField
              label={en ? 'Phone' : 'رقم الهاتف'}
              type="tel"
              placeholder={en ? 'Optional' : 'اختياري'}
              name="phone"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              error={formErrors.phone}
            />
          </div>
          {isNew ? (
            <>
              <InputField
                label={en ? 'Password' : 'كلمة المرور'}
                type="password"
                placeholder={en ? 'At least 8 characters' : '8 أحرف على الأقل'}
                name="password"
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                error={formErrors.password}
                autoComplete="new-password"
                required
              />
              <InputField
                label={en ? 'Confirm password' : 'تأكيد كلمة المرور'}
                type="password"
                placeholder={en ? 'Repeat password' : 'أعد إدخال كلمة المرور'}
                name="passwordConfirmation"
                value={form.passwordConfirmation}
                onChange={(e) => updateField('passwordConfirmation', e.target.value)}
                error={formErrors.passwordConfirmation}
                autoComplete="new-password"
                required
              />
            </>
          ) : null}
          <SelectField
            label={en ? 'Role' : 'الدور'}
            placeholder={en ? 'Select a role' : 'اختر الدور'}
            name="role"
            value={form.role}
            onChange={(e) => updateField('role', e.target.value)}
            options={roleOptions}
            error={formErrors.role}
            required
          />
          {form.role === 'store-manager' ? (
            <SelectField
              label={en ? 'Store' : 'المتجر'}
              placeholder={en ? 'No store' : 'بدون متجر'}
              name="storeId"
              value={form.storeId}
              onChange={(e) => updateField('storeId', e.target.value)}
              options={storeOptions}
              error={formErrors.storeId}
            />
          ) : form.role === 'online-manager' ? (
            <p className={styles.helperText} role="status">
              {en ? 'This account will be linked to the online store automatically.' : 'سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.'}
            </p>
          ) : null}
          <SelectField
            label={en ? 'Status' : 'الحالة'}
            name="status"
            value={form.status}
            onChange={(e) => updateField('status', e.target.value)}
            options={statuses}
            error={formErrors.status}
          />
        </form>
      </Modal>

      {/* View User Modal */}
      <Modal
        isOpen={viewUser !== null}
        onClose={() => setViewUser(null)}
        title={en ? 'User details' : 'عرض بيانات المستخدم'}
        {...dialogProps}
        footer={<Button variant="ghost" onClick={() => setViewUser(null)}>{en ? 'Close' : 'إغلاق'}</Button>}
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

            <div className={styles.viewUserGrid}>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'Role' : 'الدور'}</span>
                <Badge text={roleOf(viewUser)} variant={ROLE_VARIANT[viewUser.roleKey] || 'default'} />
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'Status' : 'الحالة'}</span>
                <Badge text={statusOf(viewUser)} variant={STATUS_VARIANT[viewUser.statusKey] || 'default'} />
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'Store' : 'المتجر'}</span>
                <span className={styles.viewUserValue}><bdi>{storeOf(viewUser) || '—'}</bdi></span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'Phone' : 'رقم الهاتف'}</span>
                <span className={styles.viewUserValue}><bdi dir="ltr">{viewUser.phone || '—'}</bdi></span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'Registered' : 'تاريخ التسجيل'}</span>
                <span className={styles.viewUserValue}>{formatDate(viewUser.registeredAt)}</span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'Last active' : 'آخر نشاط'}</span>
                <span className={styles.viewUserValue}>{activity(viewUser.lastActive, en)}</span>
              </div>
              <div className={styles.viewUserItem}>
                <span className={styles.viewUserLabel}>{en ? 'User ID' : 'معرف المستخدم'}</span>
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
        title={en ? 'Reset password' : 'إعادة تعيين كلمة المرور'}
        size="sm"
        {...dialogProps}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetUser(null)} disabled={isResetting}>{en ? 'Cancel' : 'إلغاء'}</Button>
            <Button type="submit" form="reset-password-form" icon={KeyRound} loading={isResetting}>
              {en ? 'Reset password' : 'إعادة التعيين'}
            </Button>
          </>
        }
      >
        {resetUser ? (
          <form id="reset-password-form" className={styles.formGrid} onSubmit={handleResetPassword} noValidate>
            <div className={styles.formFull}>
              <p className={styles.resetNotice}>
                {en ? 'This replaces the password for' : 'ستُستبدل كلمة مرور'}{' '}
                <strong><bdi>{resetUser.fullName}</bdi></strong>
                {' '}(<bdi dir="ltr">{resetUser.email}</bdi>){en ? '. Share the new password with them directly.' : ' بكلمة المرور الجديدة، فأبلغه بها بنفسك'}
              </p>
            </div>
            <div className={styles.formFull}>
              <InputField
                label={en ? 'New password' : 'كلمة المرور الجديدة'}
                type="password"
                placeholder={en ? 'At least 8 characters' : '8 أحرف على الأقل'}
                name="password"
                value={resetForm.password}
                onChange={(e) => setResetForm((f) => ({ ...f, password: e.target.value }))}
                error={resetErrors.password}
                autoComplete="new-password"
                required
              />
            </div>
            <div className={styles.formFull}>
              <InputField
                label={en ? 'Confirm password' : 'تأكيد كلمة المرور'}
                type="password"
                placeholder={en ? 'Repeat password' : 'أعد إدخال كلمة المرور'}
                name="passwordConfirmation"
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
