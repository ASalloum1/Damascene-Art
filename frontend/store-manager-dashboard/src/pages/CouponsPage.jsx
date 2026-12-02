import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, TicketPercent, Trash2 } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import styles from './HubTabs.module.css';

const INITIAL_FORM = {
  name: '',
  code: '',
  type: 'percentage',
  value: '10',
  audience: 'public',
  is_active: true,
};

export default function CouponsPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  const loadCoupons = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const data = await request('coupons', signal);
      if (!signal?.aborted) {
        setCoupons(data?.coupons ?? []);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      console.error('CouponsPage.loadCoupons: failed to load coupons', {
        status: err?.status,
        message: err?.message,
      });
      setError(english ? 'Could not load coupons.' : 'تعذّر تحميل الكوبونات.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [request, english]);

  useEffect(() => {
    const controller = new AbortController();
    loadCoupons(controller.signal);
    return () => controller.abort();
  }, [loadCoupons]);

  async function handleCreate(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request('createCoupon', {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        type: form.type,
        value: Number(form.value),
        audience: form.audience,
        is_active: form.is_active,
      });
      setForm(INITIAL_FORM);
      await loadCoupons();
    } catch (err) {
      console.error('CouponsPage.handleCreate: failed to create coupon', {
        status: err?.status,
        message: err?.message,
      });
      setError(err?.message || (english ? 'Could not create coupon.' : 'تعذّر إنشاء الكوبون.'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(coupon) {
    try {
      await request('updateCoupon', coupon.audience || 'public', coupon.id, {
        is_active: !coupon.is_active,
      });
      await loadCoupons();
    } catch (err) {
      console.error('CouponsPage.toggleStatus: failed to update coupon', {
        couponId: coupon.id,
        status: err?.status,
        message: err?.message,
      });
      setError(english ? 'Could not update coupon status.' : 'تعذّر تحديث حالة الكوبون.');
    }
  }

  async function handleDelete(coupon) {
    try {
      await request('deleteCoupon', coupon.audience || 'public', coupon.id);
      await loadCoupons();
    } catch (err) {
      console.error('CouponsPage.handleDelete: failed to delete coupon', {
        couponId: coupon.id,
        status: err?.status,
        message: err?.message,
      });
      setError(english ? 'Could not delete coupon.' : 'تعذّر حذف الكوبون.');
    }
  }

  return (
    <section className={styles.hub} aria-labelledby="online-coupons-heading">
      <div className={styles.tabBar} style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <TicketPercent size={20} aria-hidden="true" />
          <h2 id="online-coupons-heading" style={{ margin: 0, fontSize: '18px' }}>
            {english ? `Online Coupons (${coupons.length})` : `الكوبونات (${coupons.length})`}
          </h2>
        </div>
        <button type="button" className={styles.tabBtn} onClick={() => loadCoupons()} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" /> {english ? 'Refresh' : 'تحديث'}
        </button>
      </div>

      {error ? <p role="alert" style={{ color: 'var(--color-red)', margin: 0 }}>{error}</p> : null}

      <form
        onSubmit={handleCreate}
        className={styles.tabBar}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', alignItems: 'end' }}
      >
        <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
          <span>{english ? 'Coupon name' : 'اسم الكوبون'}</span>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm((cur) => ({ ...cur, name: e.target.value }))}
            style={{ minHeight: '38px', paddingInline: '10px' }}
          />
        </label>
        <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
          <span>{english ? 'Code' : 'الرمز'}</span>
          <input
            type="text"
            required
            dir="ltr"
            value={form.code}
            onChange={(e) => setForm((cur) => ({ ...cur, code: e.target.value }))}
            style={{ minHeight: '38px', paddingInline: '10px' }}
          />
        </label>
        <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
          <span>{english ? 'Discount type' : 'نوع الخصم'}</span>
          <select
            value={form.type}
            onChange={(e) => setForm((cur) => ({ ...cur, type: e.target.value }))}
            style={{ minHeight: '38px', paddingInline: '10px' }}
          >
            <option value="percentage">{english ? 'Percentage (%)' : 'نسبة مئوية (%)'}</option>
            <option value="fixed">{english ? 'Fixed ($)' : 'مبلغ ثابت ($)'}</option>
          </select>
        </label>
        <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
          <span>{english ? 'Value' : 'القيمة'}</span>
          <input
            type="number"
            min="0"
            step="0.01"
            required
            dir="ltr"
            value={form.value}
            onChange={(e) => setForm((cur) => ({ ...cur, value: e.target.value }))}
            style={{ minHeight: '38px', paddingInline: '10px' }}
          />
        </label>
        <button type="submit" className={`${styles.tabBtn} ${styles.tabActive}`} disabled={saving}>
          <Plus size={15} aria-hidden="true" /> {english ? 'Add Coupon' : 'إضافة كوبون'}
        </button>
      </form>

      {loading && coupons.length === 0 ? (
        <p role="status">{english ? 'Loading coupons...' : 'جارٍ تحميل الكوبونات...'}</p>
      ) : coupons.length === 0 ? (
        <p>{english ? 'No coupons available.' : 'لا توجد كوبونات حالياً.'}</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'start', padding: '10px' }}>{english ? 'Name' : 'الاسم'}</th>
                <th style={{ textAlign: 'start', padding: '10px' }}>{english ? 'Code' : 'الرمز'}</th>
                <th style={{ textAlign: 'start', padding: '10px' }}>{english ? 'Value' : 'القيمة'}</th>
                <th style={{ textAlign: 'start', padding: '10px' }}>{english ? 'Status' : 'الحالة'}</th>
                <th style={{ textAlign: 'start', padding: '10px' }}>{english ? 'Actions' : 'الإجراءات'}</th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((coupon) => (
                <tr key={`${coupon.audience}-${coupon.id}`}>
                  <td style={{ padding: '10px' }}>{coupon.name}</td>
                  <td style={{ padding: '10px' }} dir="ltr">{coupon.code}</td>
                  <td style={{ padding: '10px' }} dir="ltr">
                    {coupon.type === 'percentage' ? `${coupon.value}%` : `${coupon.value} $`}
                  </td>
                  <td style={{ padding: '10px' }}>
                    {coupon.is_active
                      ? (english ? 'Active' : 'فعّال')
                      : (english ? 'Inactive' : 'متوقف')}
                  </td>
                  <td style={{ padding: '10px', display: 'flex', gap: '8px' }}>
                    <button type="button" className={styles.tabBtn} onClick={() => toggleStatus(coupon)}>
                      {coupon.is_active
                        ? (english ? 'Deactivate' : 'إيقاف')
                        : (english ? 'Activate' : 'تفعيل')}
                    </button>
                    <button type="button" className={styles.tabBtn} onClick={() => handleDelete(coupon)} aria-label={english ? 'Delete coupon' : 'حذف الكوبون'}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
