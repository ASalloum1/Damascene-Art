import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../../shared/countWords.mjs';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import wb from '../../../../shared/DailyWorkbench.module.css';
import { useManagementPrototype } from './useManagementPrototype.js';
import { DirectoryHead, ManagementHeader, RecordDetails, RecordLink } from './ManagementPrototype.jsx';
import layout from './ManagementPrototype.module.css';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  UserPlus,
  Users,
  Eye,
  Pencil,
  KeyRound,
  CheckCircle,
  XCircle,
  FunnelX,
} from 'lucide-react';
import DataTable from '../../components/ui/DataTable.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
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
import { draftChanged } from '../../../../shared/draftChanged.mjs';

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

/** What the form shows before anything is typed: empty while adding, the account's values while editing. */
const formOf = (user) => (user ? {
  ...EMPTY_FORM,
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  phone: user.phone,
  role: user.roleKey,
  // Only a store manager's branch is a choice here; an online manager's Online store is not (#332).
  storeId: user.roleKey === 'store-manager' && user.storeId ? String(user.storeId) : '',
  status: user.statusKey,
} : { ...EMPTY_FORM });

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

// #335: the backend refuses a role change on `role` when the Online store already has a manager (Q2) or when
// a store manager still runs a branch (review S4). Returns the page's own text, or null for another refusal.
async function roleRefusal(error, en, editingUser) {
  if (error?.status !== 422) return null;
  const text = String(error.body?.errors?.role ?? '');
  if (/already assigned/i.test(text)) {
    const message = en ? 'The online store already has a manager' : 'يوجد مدير للمتجر الإلكتروني بالفعل';
    try {
      // Another admin may have replaced the manager since this form opened.
      const { users } = await fetchUsers({ role: 'online-manager' });
      const name = users.find(user => user.store && user.id !== editingUser?.id)?.full_name;
      return name ? <>{message}: <bdi>{name}</bdi></> : message;
    } catch (lookupError) {
      console.error('UserManagementPage.roleRefusal: online manager lookup failed', lookupError?.status);
      return message;
    }
  }
  if (/branch before/i.test(text)) return en ? "Remove the manager's branch first, then change the role" : 'أزِل ربط المدير بالفرع أولاً ثم غيّر دوره';
  return null;
}

const serverMessages = (en, roleError) => ({
  ...Object.fromEntries(Object.keys(SERVER_FIELD).map(key => [key, en ? 'Check this value' : 'القيمة غير مقبولة، راجعها'])),
  role: roleError ?? (en ? 'Check this value' : 'القيمة غير مقبولة، راجعها'),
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
    noDefectRefusals: user.no_defect_refusals,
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

export default function UserManagementPage({ navigationOptions = {}, onFilterChange }) {
  const { showToast } = useToast();
  const { en, lang, pageProps, dialogProps } = useManagementPrototype(undefined, 'c');
  const statuses = [
    { value: 'active', label: en ? 'Active' : 'نشط' },
    { value: 'disabled', label: en ? 'Disabled' : 'معطّل' },
  ];
  const roleOptions = Object.entries(roles).map(([value, labels]) => ({ value, label: labels[Number(en)] }));
  const roleOf = user => roles[user.roleKey]?.[Number(en)] ?? user.role;
  const statusOf = user => statuses.find(item => item.value === user.statusKey)?.label ?? user.status;
  const storeOf = user => user.store && user.roleKey === 'online-manager' && en ? 'Online Store' : user.store;
  // Customers have no store, so their no-defect refusals take its place (#303; owner, 2026-12-20).
  const storeOrRefusals = user => user.roleKey === 'customers'
    ? [en ? 'Refusals without defect' : 'مرات الرفض بلا عيب', toLatinNum(user.noDefectRefusals)]
    : [en ? 'Store' : 'المتجر', <bdi>{storeOf(user) || '—'}</bdi>];
  const [recordId, setRecordId] = useState(null);

  // Data
  const [users, setUsers]         = useState([]);
  const [stores, setStores]       = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Filter state
  // The filters live in the address, so a refresh or a shared link keeps them. An unknown value means no filter.
  const search = navigationOptions.q ?? '';
  const roleFilter = Object.hasOwn(roles, navigationOptions.role ?? '') ? navigationOptions.role : '';
  const statusFilter = statuses.some(({ value }) => value === navigationOptions.status) ? navigationOptions.status : '';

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
  const userForm = useRef(null);
  const passwordForm = useRef(null);
  // #333: one status change (single or bulk) at a time. The ref stops a second click before the re-render;
  // the state disables the controls and shows which bulk action runs.
  const statusRunning = useRef(false);
  const [statusBusy, setStatusBusy] = useState(null);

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
    // ADR 0034: a field's error goes when that field's value changes; leaving the store manager role empties the
    // store, and the mismatch error belongs to both password fields.
    setFormErrors((errors) => ({
      ...errors,
      [field]: undefined,
      ...(field === 'role' && value !== 'store-manager' ? { storeId: undefined } : null),
      ...(field === 'password' ? { passwordConfirmation: undefined } : null),
    }));
  }

  const openAddModal = useCallback(() => {
    setEditingUser(null);
    setForm({ ...EMPTY_FORM });
    setFormErrors({});
    setFormOpen(true);
  }, []);

  const openEditModal = useCallback((user) => {
    setEditingUser(user);
    setForm(formOf(user));
    setFormErrors({});
    setFormOpen(true);
  }, []);

  const startForm = formOf(editingUser);
  const formEdited = formOpen && draftChanged(form, startForm);
  const formChanges = useUnsavedChanges(formEdited, () => {
    setFormOpen(false);
    setEditingUser(null);
    setFormErrors({});
  });
  const resetEdited = resetUser !== null && Boolean(resetForm.password || resetForm.passwordConfirmation);
  const resetChanges = useUnsavedChanges(resetEdited, () => setResetUser(null));

  async function handleSaveUser(event) {
    event?.preventDefault();
    const isNew = editingUser === null;
    const errors = validateUserForm(form, { withPassword: isNew }, en);
    // ADR 0034: errors on unchanged fields stay until the server's answer replaces them.
    setFormErrors((current) => ({ ...current, ...errors }));
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(userForm);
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
      // ADR 0034: only a 422 answers for the fields; another failure leaves their lines as they were.
      const roleError = await roleRefusal(error, en, editingUser);
      if (error?.status === 422) {
        setFormErrors(serverFieldErrors(error, SERVER_FIELD, serverMessages(en, roleError)));
        focusFirstInvalid(userForm);
      }
      showToast({
        message: roleError ?? apiErrorMessage(error, { lang }),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  }

  const handleToggleStatus = useCallback(async (user) => {
    if (statusRunning.current) return;
    statusRunning.current = true;
    setStatusBusy('single');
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
    } finally {
      statusRunning.current = false;
      setStatusBusy(null);
    }
  }, [reload, showToast, en, lang]);

  const openResetPasswordModal = useCallback((user) => {
    setResetUser(user);
    setResetForm({ ...EMPTY_RESET });
    setResetErrors({});
  }, []);

  function updateResetField(field, value) {
    setResetForm((f) => ({ ...f, [field]: value }));
    // ADR 0034: as in the user form, the mismatch error belongs to both password fields.
    setResetErrors((errors) => ({ ...errors, [field]: undefined, ...(field === 'password' ? { passwordConfirmation: undefined } : null) }));
  }

  async function handleResetPassword(event) {
    event?.preventDefault();
    const errors = {};
    if (resetForm.password.length < 8) errors.password = (en ? 'Use at least 8 characters' : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
    if (resetForm.password !== resetForm.passwordConfirmation) {
      errors.passwordConfirmation = (en ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين');
    }
    setResetErrors((current) => ({ ...current, ...errors }));
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(passwordForm);
      return;
    }

    setIsResetting(true);
    try {
      await resetUserPassword(resetUser.id, resetForm.password, resetForm.passwordConfirmation);
      showToast({ message: <>{en ? 'Password reset for' : 'تم تعيين كلمة مرور جديدة لـ'} <bdi>{resetUser.fullName}</bdi></>, type: 'success' });
      setResetUser(null);
    } catch (error) {
      console.error(`UserManagementPage.handleResetPassword: user ${resetUser.id}`, error);
      if (error?.status === 422) {
        setResetErrors(serverFieldErrors(error, { password: 'password' }, serverMessages(en)));
        focusFirstInvalid(passwordForm);
      }
      showToast({ message: apiErrorMessage(error, { lang }), type: 'error' });
    } finally {
      setIsResetting(false);
    }
  }

  async function handleBulkStatus(status) {
    if (statusRunning.current) return;
    statusRunning.current = true;
    setStatusBusy(status);
    const selected = new Set(selectedIds);
    const targets = filteredRows.filter((u) => selected.has(u.id) && u.statusKey !== status);
    const results = await Promise.allSettled(targets.map((u) => updateUserStatus(u.id, status)));
    statusRunning.current = false;
    setStatusBusy(null);
    const failed = results.filter((r) => r.status === 'rejected');
    failed.forEach((r) => console.error('UserManagementPage.handleBulkStatus: update failed', r.reason));
    const failedMessage = targets.length === 1
      ? (en ? 'Could not update the account' : 'تعذّر تحديث الحساب')
      : (en ? `Could not update ${failed.length} of ${countWords('account', targets.length, 'en')}` : `تعذّر تحديث ${failed.length} من ${countWords('account', targets.length, 'ar', { afterPreposition: true })}`);
    const successMessage = targets.length === 0
      ? (en ? 'No accounts need updating' : 'لا توجد حسابات بحاجة إلى تحديث')
      : (en ? `Accounts updated: ${targets.length}` : `تم تحديث ${countWords('account', targets.length, 'ar', { afterPreposition: true })}`);
    showToast({
      message: failed.length > 0
        ? failedMessage
        : successMessage,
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
            { label: en ? 'Reset password' : 'إعادة تعيين كلمة المرور', icon: KeyRound, onClick: () => openResetPasswordModal(row) },
            row.statusKey === 'active'
              ? { label: en ? 'Disable account' : 'تعطيل الحساب', icon: XCircle, danger: true, disabled: statusBusy !== null, onClick: () => handleToggleStatus(row) }
              : { label: en ? 'Enable account' : 'تفعيل الحساب', icon: CheckCircle, disabled: statusBusy !== null, onClick: () => handleToggleStatus(row) },
          ]}
        />
      ),
    },
  ];

  const isNew = editingUser === null;

  const [identity, role, , status, registered, lastActive, actions] = headers;
  const columns = [
    {
      ...identity,
      render: (_, row) => (
        <RecordLink active={current?.id === row.id} onSelect={() => setRecordId(row.id)}>
          {identity.render(null, row)}
        </RecordLink>
      ),
    },
    role, status,
  ];

  const bulkActions = selectedIds.length > 0 ? (
    <div data-bulk className={`${styles.bulkActions} slideInDown`}>
      <div className={styles.bulkInfo}>
        <span className={styles.bulkCount}>{toLatinNum(selectedIds.length)}</span>
        <span>{en ? 'selected' : 'مستخدمين مختارين'}</span>
      </div>
      <div className={styles.bulkButtons}>
        <Button variant="ghost" size="sm" icon={CheckCircle} loading={statusBusy === 'active'} disabled={statusBusy !== null} onClick={() => handleBulkStatus('active')}>{en ? 'Enable' : 'تفعيل'}</Button>
        <Button variant="ghost" size="sm" icon={XCircle} loading={statusBusy === 'disabled'} disabled={statusBusy !== null} onClick={() => handleBulkStatus('disabled')}>{en ? 'Disable' : 'تعطيل'}</Button>
        <div className={styles.bulkDivider} />
        <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>{en ? 'Clear selection' : 'إلغاء التحديد'}</Button>
      </div>
    </div>
  ) : null;
  const table = loadError ? (
    <LoadFailure
      inPanel
      title={en ? 'Could not load users' : 'تعذّر تحميل المستخدمين'}
      cause={apiErrorMessage(loadError, { lang })}
      onRetry={reload}
    />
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
      pagination={isLoading && users.length === 0 ? null : {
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
  function changeFilters(filters) {
    onFilterChange(filters);
    setPage(1);
    setSelectedIds([]);
  }
  const searchLabel = en ? 'Search by name or email…' : 'بحث بالاسم أو البريد…';
  const statusSelect = (
    <SelectField ariaLabel={status.label} options={statuses} value={statusFilter}
      placeholder={en ? 'All statuses' : 'كل الحالات'} onChange={event => changeFilters({ status: event.target.value })} />
  );

  return (
    <div {...pageProps}>
          <ManagementHeader icon={Users} title={en ? 'User management' : 'إدارة المستخدمين'}
            subtitle={en ? 'Manage roles, store assignments and account access.' : 'إدارة الأدوار وربط الحسابات بالمتاجر والتحكّم بالوصول.'}
            action={en ? 'Add user' : 'إضافة مستخدم جديد'} addIcon={UserPlus} onAdd={openAddModal}
            disabled={Boolean(loadError) || isLoading} />
          {bulkActions}
          <div className={layout.split}>
            <section className={wb.panel} aria-busy={isLoading}>
              <DirectoryHead lang={lang} title={en ? 'Users' : 'المستخدمون'} search={search}
                onSearch={q => changeFilters({ q })} placeholder={searchLabel}>
                <div className={layout.filters}>
                    <SelectField ariaLabel={role.label} options={roleCounts.slice(1).map(item => ({ ...item, label: `${item.label} (${item.count})` }))} value={roleFilter}
                      placeholder={en ? 'All roles' : 'كل الأدوار'} onChange={e => changeFilters({ role: e.target.value })} />
                  {statusSelect}
                  {/* Owner review 2026-12-20: icon-only, square and gold, as tall as the filter selects. */}
                  <button type="button" className={`${wb.primaryBtn} ${styles.resetFilters}`} onClick={() => changeFilters({ q: '', role: '', status: '' })}
                    aria-label={en ? 'Clear filters' : 'مسح الفلاتر'} title={en ? 'Clear filters' : 'مسح الفلاتر'}>
                    <FunnelX size={18} aria-hidden="true" />
                  </button>
                </div>
              </DirectoryHead>
              {table}
            </section>
            {current && !isLoading && !loadError && (
              <RecordDetails title={<bdi>{current.fullName}</bdi>} badge={status.render(null, current)}
                entries={[
                  [role.label, roleOf(current)],
                  storeOrRefusals(current),
                  [en ? 'Email' : 'البريد الإلكتروني', <bdi dir="ltr">{current.email}</bdi>],
                  [en ? 'Phone' : 'رقم الهاتف', <bdi dir="ltr">{current.phone || '—'}</bdi>],
                  [registered.label, formatDate(current.registeredAt)],
                  [lastActive.label, activity(current.lastActive, en)],
                  [en ? 'User ID' : 'معرف المستخدم', toLatinNum(current.id)],
                ]}>
                {/* Review S2: no edit while a status change runs, so the form opens from the re-read account. */}
                <button className={wb.secondaryBtn} disabled={statusBusy !== null} onClick={() => openEditModal(current)}>
                  <Pencil size={16} />{en ? 'Edit user' : 'تعديل بيانات المستخدم'}
                </button>
                {actions.render(null, current)}
              </RecordDetails>
            )}
          </div>

      {/* Add / Edit User Modal */}
      <Modal
        isOpen={formOpen}
        suspended={formChanges.asking}
        onClose={isSaving ? undefined : formChanges.requestClose}
        title={isNew ? (en ? 'Add user' : 'إضافة مستخدم جديد') : (en ? 'Edit user' : 'تعديل بيانات المستخدم')}
        {...dialogProps}
        footer={
          <>
            <Button variant="ghost" onClick={formChanges.requestClose} disabled={isSaving}>{en ? 'Cancel' : 'إلغاء'}</Button>
            <Button type="submit" form="user-form" loading={isSaving}>
              {isNew ? (en ? 'Create user' : 'إنشاء المستخدم') : (en ? 'Save changes' : 'حفظ التعديلات')}
            </Button>
          </>
        }
      >
        {/* Owner review 2026-12-20: the fields sit in three titled groups; role and status share a row. */}
        <form ref={userForm} id="user-form" className={styles.userForm} data-edited={formEdited} onSubmit={handleSaveUser} noValidate>
          <fieldset className={styles.formSection}>
            <legend className={styles.formLegend}>{en ? 'Personal details' : 'البيانات الشخصية'}</legend>
            <div className={styles.sectionGrid}>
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
            </div>
          </fieldset>
          {isNew ? (
            <fieldset className={styles.formSection}>
              <legend className={styles.formLegend}>{en ? 'Sign-in details' : 'بيانات الدخول'}</legend>
              <div className={styles.sectionGrid}>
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
              </div>
            </fieldset>
          ) : null}
          <fieldset className={styles.formSection}>
            <legend className={styles.formLegend}>{en ? 'Access' : 'الصلاحيات'}</legend>
            <div className={styles.sectionGrid}>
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
              <SelectField
                label={en ? 'Status' : 'الحالة'}
                name="status"
                value={form.status}
                onChange={(e) => updateField('status', e.target.value)}
                options={statuses}
                error={formErrors.status}
              />
              {form.role === 'store-manager' ? (
                <div className={styles.formFull}>
                  <SelectField
                    label={en ? 'Store' : 'المتجر'}
                    placeholder={en ? 'No store' : 'بدون متجر'}
                    name="storeId"
                    value={form.storeId}
                    onChange={(e) => updateField('storeId', e.target.value)}
                    options={storeOptions}
                    error={formErrors.storeId}
                  />
                </div>
              ) : form.role === 'online-manager' ? (
                <p className={`${styles.helperText} ${styles.formFull}`} role="status">
                  {en ? 'This account will be linked to the online store automatically.' : 'سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.'}
                </p>
              ) : null}
            </div>
          </fieldset>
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
                <span className={styles.viewUserLabel}>{storeOrRefusals(viewUser)[0]}</span>
                <span className={styles.viewUserValue}>{storeOrRefusals(viewUser)[1]}</span>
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
        suspended={resetChanges.asking}
        onClose={isResetting ? undefined : resetChanges.requestClose}
        title={en ? 'Reset password' : 'إعادة تعيين كلمة المرور'}
        size="sm"
        {...dialogProps}
        footer={
          <>
            <Button variant="ghost" onClick={resetChanges.requestClose} disabled={isResetting}>{en ? 'Cancel' : 'إلغاء'}</Button>
            <Button type="submit" form="reset-password-form" icon={KeyRound} loading={isResetting}>
              {en ? 'Reset password' : 'إعادة التعيين'}
            </Button>
          </>
        }
      >
        {resetUser ? (
          <form ref={passwordForm} id="reset-password-form" className={styles.formGrid} data-edited={resetEdited} onSubmit={handleResetPassword} noValidate>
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
                onChange={(e) => updateResetField('password', e.target.value)}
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
                onChange={(e) => updateResetField('passwordConfirmation', e.target.value)}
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
