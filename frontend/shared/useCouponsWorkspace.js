// The coupons screen's state and API calls (list, VIP customers, save,
// status, delete), kept apart from its layout.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EMPTY_COUPON_FORM,
  couponCopy,
  couponFormFromCoupon,
  couponPayload,
  couponRows,
  couponSaveErrors,
  validateCouponForm,
} from './coupons.mjs';
import { focusFirstInvalid } from './focusFirstInvalid.mjs';
import { useUnsavedChanges } from './unsavedChanges.js';
import { draftChanged } from './draftChanged.mjs';

const IDLE_CUSTOMERS = { status: 'idle', items: [] };

export default function useCouponsWorkspace({ api, english, notify }) {
  const copy = couponCopy(english);
  const [coupons, setCoupons] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [openedForm, setOpenedForm] = useState(EMPTY_COUPON_FORM);
  const [form, setForm] = useState(EMPTY_COUPON_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState(IDLE_CUSTOMERS);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const customersRequested = useRef(false);
  const listing = useRef(null);
  const formRef = useRef(null);
  const edited = formOpen && draftChanged(form, openedForm);
  const { requestClose } = useUnsavedChanges(edited, () => setFormOpen(false));

  // A newer request replaces the one before it: a list asked for before a save would bring the old state back.
  const loadCoupons = useCallback(async () => {
    listing.current?.abort();
    const { signal } = (listing.current = new AbortController());
    setLoading(true);
    try {
      const data = await api.list(signal);
      if (signal.aborted) return;
      setCoupons((before) => couponRows(data?.coupons ?? [], before));
      setLoadError(null);
    } catch (error) {
      if (error?.name === 'AbortError' || signal.aborted) return;
      console.error('useCouponsWorkspace.loadCoupons: failed', { status: error?.status });
      setLoadError(error);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadCoupons();
    return () => listing.current?.abort();
  }, [loadCoupons]);

  const loadCustomers = useCallback(async () => {
    if (customersRequested.current) return;
    customersRequested.current = true;
    setCustomers({ status: 'loading', items: [] });
    try {
      const data = await api.customers();
      setCustomers({ status: 'ready', items: data?.customers ?? [] });
    } catch (error) {
      console.error('useCouponsWorkspace.loadCustomers: failed', { status: error?.status });
      customersRequested.current = false;
      setCustomers({ status: 'failed', items: [] });
    }
  }, [api]);

  function openForm(coupon = null) {
    const next = coupon ? couponFormFromCoupon(coupon) : EMPTY_COUPON_FORM;
    setEditing(coupon);
    setOpenedForm(next);
    setForm(next);
    setErrors({});
    setFormError('');
    setFormOpen(true);
    if (next.audience === 'vip') loadCustomers();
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
    event?.preventDefault();
    const fieldErrors = validateCouponForm(form, copy);
    setFormError('');
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) {
      focusFirstInvalid(formRef);
      return;
    }

    setSaving(true);
    const body = couponPayload(form, { editing: Boolean(editing) });
    try {
      if (editing) await api.update(editing.audience, editing.resourceId, body);
      else await api.create(body);
      setFormOpen(false);
      notify({ message: editing ? copy.updated(body.code) : copy.created(body.code), type: 'success' });
      await loadCoupons();
    } catch (error) {
      console.error('useCouponsWorkspace.save: failed', { couponId: editing?.id, status: error?.status });
      const mapped = couponSaveErrors(error, copy);
      setErrors(mapped.fields);
      setFormError(mapped.form);
      focusFirstInvalid(formRef);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(coupon) {
    try {
      await api.update(coupon.audience, coupon.resourceId, { is_active: !coupon.is_active });
      setCoupons((current) => current.map((item) => (item.id === coupon.id ? { ...item, is_active: !coupon.is_active } : item)));
      await loadCoupons();
    } catch (error) {
      console.error('useCouponsWorkspace.toggleStatus: failed', { couponId: coupon.id, status: error?.status });
      notify({ message: copy.toggleFailed, type: 'error' });
    }
  }

  async function copyCode({ code }) {
    try {
      await navigator.clipboard.writeText(code);
      notify({ message: copy.copied(code), type: 'success' });
    } catch {
      // A browser without the permission, or a page that is not served over HTTPS.
      notify({ message: copy.copyFailed(code), type: 'error' });
    }
  }

  /** Deletes the coupon awaiting confirmation. */
  async function confirmDelete() {
    const coupon = pendingDelete;
    if (!coupon) return;
    setDeleting(true);
    try {
      await api.remove(coupon.audience, coupon.resourceId);
      // Drop the row in the same render that closes its confirmation, so focus
      // never lands on a button that the reload is about to remove.
      setPendingDelete(null);
      setCoupons((current) => current.filter((item) => item.id !== coupon.id));
      if (editing?.id === coupon.id) setFormOpen(false);
      notify({ message: copy.deleted(coupon.code), type: 'success' });
      await loadCoupons();
    } catch (error) {
      console.error('useCouponsWorkspace.confirmDelete: failed', { couponId: coupon.id, status: error?.status });
      setPendingDelete(null);
      notify({ message: copy.deleteFailed, type: 'error' });
    } finally {
      setDeleting(false);
    }
  }

  function cancelDelete() {
    if (!deleting) setPendingDelete(null);
  }

  return {
    copy,
    coupons,
    loading,
    loadError,
    loadCoupons,
    customers,
    loadCustomers,
    editing,
    formOpen,
    form,
    formRef,
    edited,
    errors,
    formError,
    saving,
    openForm,
    closeForm: saving ? undefined : requestClose,
    updateField,
    save,
    toggleStatus,
    copyCode,
    pendingDelete,
    setPendingDelete,
    cancelDelete,
    confirmDelete,
    deleting,
  };
}
