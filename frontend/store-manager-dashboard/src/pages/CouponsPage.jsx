import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Power, RefreshCw, Trash2, Users } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import InputField from '../components/ui/InputField.jsx';
import SelectField from '../components/ui/SelectField.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import Badge from '../components/ui/Badge.jsx';
import styles from '../../../Admin-panel/src/pages/admin/CouponsManagement.module.css';
import localeStyles from './CouponsPage.module.css';

const INITIAL_FORM = { name: '', code: '', type: 'percentage', value: '10', audience: 'public', is_active: true };

export default function CouponsPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState(INITIAL_FORM);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadCoupons = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const data = await request('coupons', signal);
      if (!signal?.aborted) setCoupons((data?.coupons ?? []).map((coupon) => ({
        ...coupon, resourceId: coupon.id, id: `${coupon.audience}-${coupon.id}`,
      })));
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      console.error('CouponsPage.loadCoupons: failed', { status: err?.status });
      setError(english ? 'Could not load coupons. Try again.' : 'تعذّر تحميل الكوبونات. حاول مجدداً.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [request, english]);

  useEffect(() => {
    const controller = new AbortController();
    loadCoupons(controller.signal);
    return () => controller.abort();
  }, [loadCoupons]);

  function openForm(coupon = null) {
    setEditing(coupon);
    setForm(coupon ? { ...coupon, value: String(coupon.value) } : INITIAL_FORM);
    setFormError('');
    setModalOpen(true);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    const data = { name: form.name.trim(), code: form.code.trim().toUpperCase(), type: form.type, value: Number(form.value), is_active: form.is_active };
    try {
      if (editing) await request('updateCoupon', editing.audience, editing.resourceId, data);
      else await request('createCoupon', { ...data, audience: 'public' });
      setModalOpen(false);
      await loadCoupons();
    } catch (err) {
      console.error('CouponsPage.save: failed', { couponId: editing?.id, status: err?.status });
      setFormError(err?.message || (english ? 'Could not save coupon.' : 'تعذّر حفظ الكوبون.'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(coupon) {
    try {
      await request('updateCoupon', coupon.audience || 'public', coupon.resourceId, { is_active: !coupon.is_active });
      await loadCoupons();
    } catch (err) {
      console.error('CouponsPage.toggleStatus: failed', { couponId: coupon.id, status: err?.status });
      setError(english ? 'Could not update coupon.' : 'تعذّر تحديث حالة الكوبون.');
    }
  }

  async function remove(coupon) {
    try {
      await request('deleteCoupon', coupon.audience || 'public', coupon.resourceId);
      await loadCoupons();
    } catch (err) {
      console.error('CouponsPage.remove: failed', { couponId: coupon.id, status: err?.status });
      setError(english ? 'Could not delete coupon.' : 'تعذّر حذف الكوبون.');
    }
  }

  const headers = [
    { key: 'name', label: english ? 'Name' : 'اسم الكوبون', render: (value) => <strong className={styles.cellName}>{value}</strong> },
    { key: 'code', label: english ? 'Code' : 'الرمز', render: (value) => <bdi className={styles.cellCode}>{value}</bdi> },
    { key: 'type', label: english ? 'Type' : 'النوع', render: (value) => <Badge text={value === 'percentage' ? (english ? 'Percentage' : 'نسبة مئوية') : (english ? 'Fixed' : 'قيمة ثابتة')} variant={value === 'percentage' ? 'info' : 'warning'} /> },
    { key: 'value', label: english ? 'Discount' : 'الخصم', render: (value, row) => <span className={styles.cellValue}>{value}{row.type === 'percentage' ? '%' : ' $'}</span> },
    { key: 'audience', label: english ? 'Customers' : 'العملاء', render: (value, row) => <span className={styles.cellCustomers}><Users size={14} aria-hidden="true" />{value === 'vip' ? (english ? `${row.customer_ids?.length || 0} VIP customers` : `${row.customer_ids?.length || 0} عميل VIP`) : (english ? 'All customers' : 'كل العملاء')}</span> },
    { key: 'is_active', label: english ? 'Status' : 'الحالة', render: (value) => value ? (english ? 'Active' : 'فعّال') : (english ? 'Inactive' : 'متوقف') },
    { key: 'actions', label: english ? 'Actions' : 'الإجراءات', render: (_, row) => <ActionMenu label={english ? 'Options' : 'خيارات'} actions={[
      { label: english ? 'Edit' : 'تعديل', icon: Pencil, onClick: () => openForm(row) },
      { label: row.is_active ? (english ? 'Deactivate' : 'إيقاف') : (english ? 'Activate' : 'تفعيل'), icon: Power, onClick: () => toggleStatus(row) },
      { label: english ? 'Delete' : 'حذف', icon: Trash2, danger: true, onClick: () => remove(row) },
    ]} /> },
  ];

  const field = (key) => ({ value: form[key], onChange: (event) => setForm((current) => ({ ...current, [key]: event.target.value })) });

  return (
    <div className={styles.page} dir={english ? 'ltr' : 'rtl'}>
      <header className={styles.pageHeader}>
        <div className={styles.headerTitle}>
          <h1 className={styles.pageTitle}>{english ? 'Coupons' : 'الكوبونات'}</h1>
          <p className={styles.pageSubtitle}>{english ? 'Manage online discount coupons.' : 'أنشئ وأدر كوبونات الخصم الثابتة أو النسبية.'}</p>
        </div>
        <Button icon={RefreshCw} variant="outline" onClick={() => loadCoupons()} disabled={loading}>{english ? 'Refresh' : 'تحديث'}</Button>
        <Button icon={Plus} onClick={() => openForm()}>{english ? 'Add coupon' : 'إضافة كوبون جديد'}</Button>
      </header>
      {error ? <p role="alert">{error}<Button variant="ghost" onClick={() => loadCoupons()}>{english ? 'Try again' : 'إعادة المحاولة'}</Button></p> : null}
      <div className={styles.tableCard}><DataTable headers={headers} rows={coupons} loading={loading} emptyState={<EmptyState title={english ? 'No coupons available.' : 'لا توجد كوبونات حالياً.'} description={english ? 'Add a coupon to get started.' : 'أضف كوبوناً للبدء.'} />} /></div>
      <Modal isOpen={modalOpen} dir={english ? 'ltr' : 'rtl'} onClose={() => { if (!saving) setModalOpen(false); }} title={editing ? (english ? 'Edit coupon' : 'تعديل الكوبون') : (english ? 'Add coupon' : 'إضافة كوبون جديد')} footer={<>
        <Button variant="ghost" disabled={saving} onClick={() => setModalOpen(false)}>{english ? 'Cancel' : 'إلغاء'}</Button>
        <Button type="submit" form="coupon-form" loading={saving}>{editing ? (english ? 'Save changes' : 'حفظ التعديلات') : (english ? 'Create coupon' : 'إنشاء الكوبون')}</Button>
      </>}>
        <form id="coupon-form" dir={english ? 'ltr' : 'rtl'} className={`${styles.formGrid} ${localeStyles.form}`} onSubmit={save}>
          <div className={styles.formFull}><InputField label={english ? 'Coupon name' : 'اسم الكوبون'} required {...field('name')} /></div>
          <div className={styles.formFull}><InputField label={english ? 'Code' : 'رمز الكوبون'} required dir="ltr" {...field('code')} /></div>
          <SelectField label={english ? 'Discount type' : 'نوع الخصم'} options={[{ value: 'percentage', label: english ? 'Percentage (%)' : 'نسبة مئوية (%)' }, { value: 'fixed', label: english ? 'Fixed ($)' : 'قيمة ثابتة ($)' }]} {...field('type')} />
          <InputField label={english ? 'Value' : 'قيمة الخصم'} type="number" min="0.01" step="0.01" max={form.type === 'percentage' ? '100' : undefined} required {...field('value')} />
          <label className={styles.formFull}><input type="checkbox" checked={form.is_active} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} />{english ? 'Active' : 'فعّال'}</label>
          {formError ? <p role="alert" className={styles.formFull}>{formError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
