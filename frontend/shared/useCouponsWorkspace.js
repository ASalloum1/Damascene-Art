// The coupons screen's state and API calls (list, VIP customers, save,
// status, delete), kept apart from its layout.
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  EMPTY_COUPON_FORM,
  couponCopy,
  couponFormFromCoupon,
  couponKey,
  couponPayload,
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
  const formRef = useRef(null);
  const edited = formOpen && draftChanged(form, openedForm);
  const { requestClose } = useUnsavedChanges(edited, () => setFormOpen(false));

  const loadCoupons = useCallback(async (signal) => {
    setLoading(true);
    try {
      const data = await api.list(signal);
      if (signal?.aborted) return;
      setCoupons((data?.coupons ?? []).map((coupon) => ({ ...coupon, resourceId: coupon.id, id: couponKey(coupon) })));
      setLoadError(null);
    } catch (error) {
      if (error?.name === 'AbortError' || signal?.aborted) return;
      console.error('useCouponsWorkspace.loadCoupons: failed', { status: error?.status });
      setLoadError(error);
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
      // The field is marked on screen before the focus moves to it.
      flushSync(() => {
        setErrors(mapped.fields);
        setFormError(mapped.form);
      });
      focusFirstInvalid(formRef);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(coupon) {
    try {
      await api.update(coupon.audience, coupon.resourceId, { is_active: !coupon.is_active });
      await loadCoupons();
    } catch (error) {
      console.error('useCouponsWorkspace.toggleStatus: failed', { couponId: coupon.id, status: error?.status });
      notify({ message: copy.toggleFailed, type: 'error' });
    }
  }

  /** Deletes the coupon awaiting confirmation; resolves true when it is gone. */
  async function confirmDelete() {
    const coupon = pendingDelete;
    if (!coupon) return false;
    setDeleting(true);
    try {
      await api.remove(coupon.audience, coupon.resourceId);
      // Drop the card in the same render that closes its confirmation, so focus
      // never lands on a trash button that the reload is about to remove.
      setPendingDelete(null);
      setCoupons((current) => current.filter((item) => item.id !== coupon.id));
      if (editing?.id === coupon.id) setFormOpen(false);
      notify({ message: copy.deleted(coupon.code), type: 'success' });
      await loadCoupons();
      return true;
    } catch (error) {
      console.error('useCouponsWorkspace.confirmDelete: failed', { couponId: coupon.id, status: error?.status });
      setPendingDelete(null);
      notify({ message: copy.deleteFailed, type: 'error' });
      return false;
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
    asking,
    errors,
    formError,
    saving,
    openForm,
    closeForm: saving ? undefined : requestClose,
    updateField,
    save,
    toggleStatus,
    pendingDelete,
    setPendingDelete,
    cancelDelete,
    confirmDelete,
    deleting,
  };
}
