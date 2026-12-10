import { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Power, RefreshCw, Trash2, Users } from 'lucide-react';
import {
  EMPTY_COUPON_FORM,
  couponCopy,
  couponFormFromCoupon,
  couponKey,
  couponPayload,
  couponSaveErrors,
  formatCouponValue,
  normalizeCouponCode,
  validateCouponForm,
} from './coupons.mjs';
import styles from './CouponsWorkspace.module.css';

const IDLE_CUSTOMERS = { status: 'idle', items: [] };

/**
 * The coupons screen shared by the admin and the online manager (#59: the
 * same coupon rights). Each panel passes its API calls and its own UI kit.
 *
 * @param {object} props
 * @param {{
 *   list: (signal?: AbortSignal) => Promise<{ coupons: object[] }>,
 *   customers: (signal?: AbortSignal) => Promise<{ customers: object[] }>,
 *   create: (body: object) => Promise<unknown>,
 *   update: (audience: string, id: number, body: object) => Promise<unknown>,
 *   remove: (audience: string, id: number) => Promise<unknown>,
 * }} props.api
 * @param {Record<'Button'|'Modal'|'ConfirmModal'|'InputField'|'SelectField'|'DataTable'|'ActionMenu'|'Badge'|'EmptyState', import('react').ElementType>} props.ui
 * @param {boolean} props.english
 * @param {(toast: { message: string, type: string }) => void} props.notify
 */
export default function CouponsWorkspace({ api, ui, english, notify }) {
  const { Button, Modal, ConfirmModal, InputField, SelectField, DataTable, ActionMenu, Badge, EmptyState } = ui;
  const copy = couponCopy(english);
  const dir = english ? 'ltr' : 'rtl';

  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_COUPON_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState(IDLE_CUSTOMERS);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const customersRequested = useRef(false);

  const loadCoupons = useCallback(async (signal) => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = await api.list(signal);
      if (signal?.aborted) return;
      setCoupons((data?.coupons ?? []).map((coupon) => ({ ...coupon, resourceId: coupon.id, id: couponKey(coupon) })));
    } catch (error) {
      if (error?.name === 'AbortError' || signal?.aborted) return;
      console.error('CouponsWorkspace.loadCoupons: failed', { status: error?.status });
      setLoadFailed(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    const controller = new AbortController();
    loadCoupons(controller.signal);
    return () => controller.abort();
  }, [loadCoupons]);

  const loadCustomers = useCallback(async () => {
    if (customersRequested.current) return;
    customersRequested.current = true;
    setCustomers({ status: 'loading', items: [] });
    try {
      const data = await api.customers();
      setCustomers({ status: 'ready', items: data?.customers ?? [] });
    } catch (error) {
      console.error('CouponsWorkspace.loadCustomers: failed', { status: error?.status });
      customersRequested.current = false;
      setCustomers({ status: 'failed', items: [] });
    }
  }, [api]);

  function openForm(coupon = null) {
    const next = coupon ? couponFormFromCoupon(coupon) : EMPTY_COUPON_FORM;
    setEditing(coupon);
    setForm(next);
    setErrors({});
    setFormError('');
    setModalOpen(true);
    if (next.audience === 'vip') loadCustomers();
  }

  function closeForm() {
    if (!saving) setModalOpen(false);
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    if (field === 'audience' && value === 'vip') loadCustomers();
  }

  async function save(event) {
    event.preventDefault();
    const fieldErrors = validateCouponForm(form, copy);
    setFormError('');
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setSaving(true);
    const body = couponPayload(form, { editing: Boolean(editing) });
    try {
      if (editing) await api.update(editing.audience, editing.resourceId, body);
      else await api.create(body);
      setModalOpen(false);
      notify({ message: editing ? copy.updated(body.code) : copy.created(body.code), type: 'success' });
      await loadCoupons();
    } catch (error) {
      console.error('CouponsWorkspace.save: failed', { couponId: editing?.id, status: error?.status });
      const mapped = couponSaveErrors(error, copy);
      setErrors(mapped.fields);
      setFormError(mapped.form);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(coupon) {
    try {
      await api.update(coupon.audience, coupon.resourceId, { is_active: !coupon.is_active });
      await loadCoupons();
    } catch (error) {
      console.error('CouponsWorkspace.toggleStatus: failed', { couponId: coupon.id, status: error?.status });
      notify({ message: copy.toggleFailed, type: 'error' });
    }
  }

  async function confirmDelete() {
    const coupon = pendingDelete;
    if (!coupon) return;
    setDeleting(true);
    try {
      await api.remove(coupon.audience, coupon.resourceId);
      setPendingDelete(null);
      notify({ message: copy.deleted(coupon.code), type: 'success' });
      await loadCoupons();
    } catch (error) {
      console.error('CouponsWorkspace.confirmDelete: failed', { couponId: coupon.id, status: error?.status });
      setPendingDelete(null);
      notify({ message: copy.deleteFailed, type: 'error' });
    } finally {
      setDeleting(false);
    }
  }

  const headers = [
    { key: 'name', label: copy.columns.name, render: (value) => <strong className={styles.cellName}>{value}</strong> },
    { key: 'code', label: copy.columns.code, render: (value) => <bdi className={styles.cellCode}>{value}</bdi> },
    {
      key: 'type',
      label: copy.columns.type,
      render: (value) => <Badge text={copy.types[value] ?? value} variant={value === 'percentage' ? 'info' : 'warning'} />,
    },
    { key: 'value', label: copy.columns.value, render: (_, row) => <bdi className={styles.cellValue}>{formatCouponValue(row)}</bdi> },
    {
      key: 'audience',
      label: copy.columns.audience,
      render: (value, row) => (
        <span className={styles.cellCustomers}>
          <Users size={14} strokeWidth={1.8} aria-hidden="true" />
          {value === 'vip' ? copy.vipCustomer(row.customers?.[0]?.name ?? '') : copy.allCustomers}
        </span>
      ),
    },
    {
      key: 'is_active',
      label: copy.columns.status,
      render: (value) => <Badge text={value ? copy.active : copy.inactive} variant={value ? 'success' : 'default'} />,
    },
    {
      key: 'actions',
      label: copy.columns.actions,
      render: (_, row) => (
        <ActionMenu
          label={copy.options}
          actions={[
            { label: copy.edit, icon: Pencil, onClick: () => openForm(row) },
            { label: row.is_active ? copy.deactivate : copy.activate, icon: Power, onClick: () => toggleStatus(row) },
            { label: copy.delete, icon: Trash2, danger: true, onClick: () => setPendingDelete(row) },
          ]}
        />
      ),
    },
  ];

  const customerOptions = customers.items.map((customer) => ({
    value: String(customer.id),
    label: `${customer.name} (${customer.email})`,
  }));
  const currentCustomer = editing?.customers?.[0];
  if (currentCustomer && !customerOptions.some((option) => option.value === String(currentCustomer.id))) {
    customerOptions.unshift({ value: String(currentCustomer.id), label: currentCustomer.name });
  }

  return (
    <div className={`${styles.page} page-enter`} dir={dir}>
      <header className={styles.pageHeader}>
        <div className={styles.headerTitle}>
          <h1 className={styles.pageTitle}>{copy.title}</h1>
          <p className={styles.pageSubtitle}>{copy.subtitle}</p>
        </div>
        <div className={styles.headerActions}>
          <Button icon={RefreshCw} variant="outline" onClick={() => loadCoupons()} disabled={loading}>{copy.refresh}</Button>
          <Button icon={Plus} onClick={() => openForm()}>{copy.add}</Button>
        </div>
      </header>

      {loadFailed ? (
        <p className={styles.loadError} role="alert">
          {copy.loadFailed}
          <Button variant="ghost" size="sm" onClick={() => loadCoupons()}>{copy.retry}</Button>
        </p>
      ) : null}

      <div className={styles.tableCard}>
        <DataTable
          headers={headers}
          rows={coupons}
          loading={loading}
          emptyState={<EmptyState title={copy.emptyTitle} description={copy.emptyHint} />}
        />
      </div>

      <Modal
        isOpen={modalOpen}
        dir={dir}
        onClose={closeForm}
        closeLabel={copy.close}
        title={editing ? copy.editTitle : copy.addTitle}
        footer={(
          <>
            <Button variant="ghost" disabled={saving} onClick={closeForm}>{copy.cancel}</Button>
            <Button type="submit" form="coupon-form" icon={editing ? Pencil : Plus} loading={saving}>
              {editing ? copy.save : copy.create}
            </Button>
          </>
        )}
      >
        <form id="coupon-form" dir={dir} className={`${styles.formGrid} ${styles.form}`} onSubmit={save} noValidate>
          <div className={styles.formFull}>
            <InputField
              label={copy.nameLabel}
              placeholder={copy.namePlaceholder}
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              error={errors.name}
              required
            />
          </div>
          <div className={styles.formFull}>
            <InputField
              label={copy.codeLabel}
              placeholder="EID2026"
              dir="ltr"
              value={form.code}
              onChange={(event) => updateField('code', normalizeCouponCode(event.target.value))}
              error={errors.code}
              hint={copy.codeHint}
              required
            />
          </div>
          <SelectField
            label={copy.typeLabel}
            value={form.type}
            onChange={(event) => updateField('type', event.target.value)}
            options={[
              { value: 'percentage', label: copy.typeOptions.percentage },
              { value: 'fixed', label: copy.typeOptions.fixed },
            ]}
            required
          />
          <InputField
            label={copy.valueLabel}
            type="number"
            min="0.01"
            step="0.01"
            max={form.type === 'percentage' ? '100' : undefined}
            value={form.value}
            onChange={(event) => updateField('value', event.target.value)}
            error={errors.value}
            hint={copy.valueHint[form.type]}
            required
          />
          <div className={styles.formFull}>
            <SelectField
              label={copy.audienceLabel}
              value={form.audience}
              onChange={(event) => updateField('audience', event.target.value)}
              options={[
                { value: 'public', label: copy.audienceOptions.public },
                { value: 'vip', label: copy.audienceOptions.vip },
              ]}
              disabled={Boolean(editing)}
              required
            />
            {editing ? <p className={styles.fieldNote}>{copy.audienceLocked}</p> : null}
          </div>
          {form.audience === 'vip' ? (
            <div className={styles.formFull}>
              <SelectField
                label={copy.customerLabel}
                value={form.customerId}
                onChange={(event) => updateField('customerId', event.target.value)}
                options={customerOptions}
                placeholder={copy.customerPlaceholder}
                error={errors.customerId}
                disabled={customers.status === 'loading'}
                required
              />
              {customers.status === 'loading' ? <p className={styles.fieldNote} role="status">{copy.customersLoading}</p> : null}
              {customers.status === 'failed' ? (
                <p className={styles.fieldNote} role="alert">
                  {copy.customersFailed}{' '}
                  <Button variant="ghost" size="sm" onClick={loadCustomers}>{copy.retry}</Button>
                </p>
              ) : null}
            </div>
          ) : null}
          <label className={`${styles.formFull} ${styles.activeToggle}`}>
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => updateField('isActive', event.target.checked)}
            />
            {copy.activeLabel}
          </label>
          {formError ? <p role="alert" className={`${styles.formFull} ${styles.formError}`}>{formError}</p> : null}
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(pendingDelete)}
        onClose={() => { if (!deleting) setPendingDelete(null); }}
        onConfirm={confirmDelete}
        title={copy.deleteTitle}
        message={pendingDelete ? copy.deleteMessage(pendingDelete.code) : ''}
        confirmLabel={copy.delete}
        cancelLabel={copy.cancel}
        loading={deleting}
      />
    </div>
  );
}
