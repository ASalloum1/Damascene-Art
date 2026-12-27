import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, FunnelX, KeyRound, Pencil, UserPlus, Users, XCircle } from 'lucide-react';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../../shared/countWords.mjs';
import { focusWasLost } from '../../../../shared/focusWasLost.js';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { holdsPhone, holdsWords } from '../../../../shared/searchText.mjs';
import PageHead from '../../../../shared/staffShell/PageHead.jsx';
import EmptyList from '../../../../shared/ui/EmptyList.jsx';
import PageTabs, { TabActions } from '../../../../shared/ui/PageTabs.jsx';
import look from '../../../../shared/ui/controls.module.css';
import t from '../../../../shared/ui/table.module.css';
import { fetchStores, fetchUsers, updateUserStatus } from '../../api/adminApi.js';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import SearchInput from '../../components/ui/SearchInput.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { useManagementPrototype } from './useManagementPrototype.js';
import AccountPanel from './users/AccountPanel.jsx';
import { accountColumns } from './users/accountColumns.jsx';
import { accountRow, inOrder, ROLES, TEAM } from './users/accountText.mjs';
import DisableQuestion from './users/DisableQuestion.jsx';
import PasswordWindow from './users/PasswordWindow.jsx';
import UserForm from './users/UserForm.jsx';
import s from './users/Accounts.module.css';

const PAGE_SIZE = 25;
const NEWEST = { key: 'registeredAt', direction: 'desc' };

/** Everybody who has an account: the team, all in sight at once, and the customers (#404). */
export default function UserManagementPage({ navigationOptions = {}, onNavigate, onFilterChange }) {
  const { showToast } = useToast();
  const { profile } = useAdmin();
  const { en, lang, pageProps, dialogProps } = useManagementPrototype(undefined, 'c');
  const tx = (ar, english) => (en ? english : ar);
  const statuses = [{ value: 'active', label: tx('نشط', 'Active') }, { value: 'disabled', label: tx('معطّل', 'Disabled') }];

  const [users, setUsers] = useState([]);
  const [stores, setStores] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [readAt, setReadAt] = useState(null);

  const [turned, setPage] = useState(null);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [sort, setSort] = useState(NEWEST);
  const [selectedIds, setSelectedIds] = useState([]);

  // One window at a time stands over the page: `form` is { user } while adding (null) or changing an account.
  const [form, setForm] = useState(null);
  const [passwordOf, setPasswordOf] = useState(null);
  const [toDisable, setToDisable] = useState(null);
  // #333: one status change (single or bulk) at a time. The ref stops a second click before the re-render;
  // the state disables the controls and shows which one runs.
  const statusRunning = useRef(false);
  const [statusBusy, setStatusBusy] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchUsers({}, options), fetchStores(options)])
      .then(([usersData, storesData]) => {
        setUsers((usersData?.users || []).map(accountRow));
        setStores(storesData?.stores || []);
        setReadAt(Date.now());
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

  // The filters and the opened account live in the address. An unknown value means no filter.
  const search = navigationOptions.q ?? '';
  const wanted = Object.hasOwn(ROLES, navigationOptions.role ?? '') ? navigationOptions.role : '';
  const statusFilter = statuses.some(({ value }) => value === navigationOptions.status) ? navigationOptions.status : '';
  const opened = users.find((user) => String(user.id) === String(navigationOptions.user));
  const tab = (wanted || opened?.roleKey) === 'customers' ? 'customers' : 'team';
  const roleFilter = tab === 'team' ? wanted : '';

  const matching = useMemo(() => users.filter((user) => (
    (!statusFilter || user.statusKey === statusFilter)
    && (holdsWords([user.fullName, user.email], search) || holdsPhone([user.phone], search))
  )), [users, search, statusFilter]);
  const team = useMemo(() => inOrder(matching.filter((user) => user.roleKey !== 'customers' && (!roleFilter || user.roleKey === roleFilter)), null, lang), [matching, roleFilter, lang]);
  const customers = useMemo(() => inOrder(matching.filter((user) => user.roleKey === 'customers'), sort, lang), [matching, sort, lang]);
  const rows = tab === 'team' ? team : customers;
  const others = tab === 'team' ? customers : team;

  // The list stands on the page of the opened account until somebody turns it.
  const pageOf = (id) => Math.floor(Math.max(0, rows.findIndex((user) => user.id === id)) / pageSize) + 1;
  const page = Math.min(turned ?? pageOf(opened?.id), Math.ceil(rows.length / pageSize) || 1);
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);

  function changeFilters(filters) {
    onFilterChange(filters);
    setPage(1);
    setSelectedIds([]);
  }
  const clearFilters = () => changeFilters({ q: '', status: '', role: tab === 'customers' ? 'customers' : '' });
  function openAccount(id) {
    setPage(pageOf(id));
    onFilterChange({ user: id });
  }
  function closeAccount() {
    setPage(page);
    // A customer that was opened by a link leaves its own list behind it, not the team's.
    onFilterChange({ user: undefined, ...(tab === 'customers' ? { role: 'customers' } : {}) });
  }

  // A saved change can take away the button that had the focus: it goes to the name of the account that was changed.
  const touched = useRef(null);
  useEffect(() => {
    if (isLoading || touched.current === null || document.querySelector('[role="dialog"], [role="alertdialog"]') || !focusWasLost()) return;
    document.querySelector(`[data-account="${touched.current}"]`)?.focus();
    touched.current = null;
  }, [isLoading]);

  const isOwn = (user) => user.id === profile?.id;
  const locked = isLoading || statusBusy !== null;
  const storeOf = (user) => (user.store && user.roleKey === 'online-manager' ? tx(user.store, 'Online store') : user.store);

  async function changeStatus(targets, status) {
    if (statusRunning.current) return;
    statusRunning.current = true;
    setStatusBusy(status);
    const results = await Promise.allSettled(targets.map((user) => updateUserStatus(user.id, status)));
    statusRunning.current = false;
    setStatusBusy(null);
    const failed = results.filter(({ status: end }) => end === 'rejected');
    failed.forEach(({ reason }) => console.error('UserManagementPage.changeStatus: update failed', { status, reason }));
    const single = targets.length === 1 ? targets[0] : null;
    touched.current = single?.id ?? null;
    if (failed.length) {
      showToast({
        message: single ? apiErrorMessage(failed[0].reason, { lang })
          : tx(`تعذّر تحديث ${failed.length} من ${countWords('account', targets.length, 'ar', { afterPreposition: true })}`, `Could not update ${failed.length} of ${countWords('account', targets.length, 'en')}`),
        type: 'error',
      });
      // One refused change leaves the page and its question as they are, to be tried again.
      if (single) return;
    } else {
      const done = status === 'active' ? tx('تم تفعيل حساب', 'Account enabled for') : tx('تم تعطيل حساب', 'Account disabled for');
      showToast({
        message: single ? <>{done} <bdi>{single.fullName}</bdi></>
          : tx(`تم تحديث ${countWords('account', targets.length, 'ar', { afterPreposition: true })}`, `Accounts updated: ${targets.length}`),
        type: 'success',
      });
    }
    setToDisable(null);
    reload();
  }

  // Stopping an account ends what its owner is doing, so it asks first. Opening it again takes nothing away.
  function askStatus(user) {
    if (user.statusKey === 'active') setToDisable({ users: [user] });
    else changeStatus([user], 'active');
  }
  function askSelected(status) {
    const selected = new Set(selectedIds);
    const different = rows.filter((user) => selected.has(user.id) && user.statusKey !== status);
    const targets = different.filter((user) => status === 'active' || !isOwn(user));
    if (targets.length === 0) {
      showToast({ message: different.length ? tx('لا تستطيع تعطيل حسابك من هنا', 'You cannot disable your own account here') : tx('لا توجد حسابات بحاجة إلى تحديث', 'No accounts need updating'), type: 'success' });
      setSelectedIds([]);
    } else if (status === 'disabled') setToDisable({ users: targets, ownLeftOut: targets.length < different.length });
    else changeStatus(targets, status);
  }

  function edit(user) {
    touched.current = user.id;
    setForm({ user });
  }
  const menuOf = (user) => (
    <ActionMenu
      label={tx(`خيارات ${user.fullName}`, `Actions for ${user.fullName}`)}
      actions={[
        // Review S2: no edit while a status change runs, so the form opens from the re-read account.
        { label: tx('تعديل البيانات', 'Edit details'), icon: Pencil, disabled: locked, onClick: () => edit(user) },
        ...(isOwn(user) ? [
          { label: tx('تغيير كلمة المرور', 'Change password'), icon: KeyRound, onClick: () => onNavigate?.('profile') },
        ] : [
          { label: tx('إعادة تعيين كلمة المرور', 'Reset password'), icon: KeyRound, onClick: () => setPasswordOf(user) },
          user.statusKey === 'active'
            ? { label: tx('تعطيل الحساب', 'Disable account'), icon: XCircle, danger: true, disabled: locked, onClick: () => askStatus(user) }
            : { label: tx('تفعيل الحساب', 'Enable account'), icon: CheckCircle, disabled: locked, onClick: () => askStatus(user) },
        ]),
      ]}
    />
  );
  const columns = accountColumns({ team: tab === 'team', english: en, now: readAt, statuses, storeOf, isOwn, menuOf, onOpen: openAccount });

  const unread = loadError || (isLoading && users.length === 0);
  const roleOptions = TEAM.map((role) => ({
    value: role, label: `${ROLES[role][Number(en)]} (${unread ? '—' : matching.filter((user) => user.roleKey === role).length})`,
  }));
  const addAccount = () => { touched.current = null; setForm({ user: null }); };
  const filtered = Boolean(search || statusFilter || roleFilter);
  const elsewhere = others.length ? tx(`، والمطابقون في «${tab === 'team' ? 'العملاء' : 'فريق العمل'}»: ${others.length}`, `, but ${others.length} in “${tab === 'team' ? 'Customers' : 'Team'}”`) : '';
  const names = tab === 'team'
    ? { noMatch: tx('لا أحد مطابق في فريق العمل', 'Nobody matches in the team'), none: tx('لا أحد في فريق العمل بعد', 'Nobody in the team yet'), hint: tx('أضف مدير متجر ليدير فرعه من لوحته.', 'Add a store manager to run a branch from their own panel.') }
    : { noMatch: tx('لا عميل مطابق', 'No customer matches'), none: tx('لا يوجد عملاء بعد', 'No customers yet'), hint: tx('يظهر هنا كل من ينشئ حساباً في الموقع.', 'Everybody who signs up on the site appears here.') };

  return (
    <div {...pageProps}>
      <PageHead />
      <PageTabs
        name="users" english={en} label={tx('أقسام المستخدمين', 'User sections')} active={tab}
        onSelect={(id) => changeFilters({ role: id === 'customers' ? 'customers' : '', user: undefined })}
        tabs={[
          { id: 'team', ar: 'فريق العمل', en: 'Team', count: unread ? '—' : team.length },
          { id: 'customers', ar: 'العملاء', en: 'Customers', count: unread ? '—' : customers.length },
        ]}
      >
        <TabActions>
          <Button icon={UserPlus} onClick={addAccount} disabled={Boolean(loadError) || isLoading}>{tx('إضافة مستخدم جديد', 'Add user')}</Button>
        </TabActions>

        {/* What is chosen takes the place of the filters, so the rows do not move under the pointer. */}
        {selectedIds.length > 0 ? (
          <div className={`${t.selection} ${s.selection}`} data-bulk>
            <span role="status">{tx(`المختار: ${countWords('account', selectedIds.length, 'ar')}`, `${countWords('account', selectedIds.length, 'en')} chosen`)}</span>
            <span>
              <Button variant="outline" size="sm" icon={CheckCircle} loading={statusBusy === 'active'} disabled={locked} onClick={() => askSelected('active')}>{tx('تفعيل', 'Enable')}</Button>
              <Button variant="outline" size="sm" icon={XCircle} disabled={locked} onClick={() => askSelected('disabled')}>{tx('تعطيل', 'Disable')}</Button>
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>{tx('إلغاء التحديد', 'Clear selection')}</Button>
            </span>
          </div>
        ) : (
          <div className={s.tools}>
            <div className={s.search}>
              <SearchInput lang={lang} value={search} onChange={(q) => changeFilters({ q })} placeholder={tx('بحث بالاسم أو البريد أو الهاتف…', 'Search by name, email or phone…')} />
            </div>
            <div className={s.filters}>
              {tab === 'team' ? (
                <SelectField ariaLabel={tx('الدور', 'Role')} options={roleOptions} value={roleFilter} placeholder={tx('كل الأدوار', 'All roles')} onChange={(event) => changeFilters({ role: event.target.value })} />
              ) : null}
              <SelectField ariaLabel={tx('الحالة', 'Status')} options={statuses} value={statusFilter} placeholder={tx('كل الحالات', 'All statuses')} onChange={(event) => changeFilters({ status: event.target.value })} />
              {/* Owner review 2026-12-20: icon only. */}
              <button type="button" className={look.icon} onClick={clearFilters} aria-label={tx('مسح الفلاتر', 'Clear filters')} title={tx('مسح الفلاتر', 'Clear filters')}>
                <FunnelX size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {loadError ? (
          <LoadFailure title={tx('تعذّر تحميل المستخدمين', 'Could not load users')} cause={apiErrorMessage(loadError, { lang })} onRetry={reload} />
        ) : (
          <section className={s.list} data-list={tab} aria-label={tab === 'team' ? tx('فريق العمل', 'Team') : tx('العملاء', 'Customers')} aria-busy={isLoading}>
            <DataTable
              lang={lang} headers={columns} rows={pageRows} selectable selected={selectedIds} onSelectChange={setSelectedIds}
              onOpen={(user) => openAccount(user.id)} loading={isLoading && users.length === 0}
              {...(tab === 'customers' ? {
                sortKey: sort.key, sortDirection: sort.direction,
                // The first press shows the latest, or the most, on top.
                onSort: (key, direction) => { setSort({ key, direction: key === sort.key ? direction : 'desc' }); setPage(1); },
              } : {})}
              emptyState={(
                <EmptyList icon={Users} english={en} filtered={filtered} onClear={clearFilters} noMatch={`${names.noMatch}${elsewhere}`}
                  none={names.none} hint={names.hint} actionLabel={tab === 'team' ? tx('إضافة مستخدم', 'Add user') : undefined} onAction={addAccount} />
              )}
              pagination={isLoading && users.length === 0 ? null : {
                page, pageSize, total: rows.length, onPageChange: setPage, onPageSizeChange: (size) => { setPageSize(size); setPage(1); },
              }}
            />
          </section>
        )}
      </PageTabs>

      {opened && !loadError ? (
        <AccountPanel
          user={opened} rows={rows} store={storeOf(opened)} own={isOwn(opened)} english={en} locked={locked}
          suspended={form !== null || passwordOf !== null || toDisable !== null}
          onSelect={openAccount} onClose={closeAccount} onEdit={edit} onPassword={setPasswordOf} onStatus={askStatus} onNavigate={onNavigate}
        />
      ) : null}

      {form ? (
        <UserForm
          user={form.user} own={form.user !== null && isOwn(form.user)} role={tab === 'customers' ? 'customers' : roleFilter} stores={stores} statuses={statuses}
          en={en} lang={lang} dialogProps={dialogProps} onClose={() => setForm(null)}
          onSaved={(fields) => {
            // A new account shows at once: its own list opens, without the filters that could hide it.
            if (form.user === null) changeFilters({ q: '', status: '', role: fields.role === 'customers' ? 'customers' : '' });
            reload();
          }}
        />
      ) : null}
      {passwordOf ? <PasswordWindow user={passwordOf} en={en} lang={lang} dialogProps={dialogProps} onClose={() => setPasswordOf(null)} /> : null}
      {toDisable ? (
        <DisableQuestion
          users={toDisable.users} ownLeftOut={toDisable.ownLeftOut} storeOf={storeOf} english={en} loading={statusBusy === 'disabled'}
          onConfirm={() => changeStatus(toDisable.users, 'disabled')} onClose={() => setToDisable(null)}
        />
      ) : null}
    </div>
  );
}
