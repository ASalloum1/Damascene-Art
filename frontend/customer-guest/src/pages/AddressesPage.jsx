import { customerFetch } from '../api/customerAuth.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, Trash2, Plus } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import styles from './AddressesPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

const emptyForm = { country: '', street: '', city: '', zip_code: '' };

// Variant A: the current page, unchanged (#250 prototype).
function AddressesPageA() {
  const { baseUrl, buildRequestInit } = useApi();
  const [addresses, setAddresses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [deletingId, setDeletingId] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const addressesRequestRef = useRef(null);
  const hasLoadedAddressesRef = useRef(false);

  const fetchAddresses = useCallback(async () => {
    addressesRequestRef.current?.abort();
    const controller = new AbortController();
    addressesRequestRef.current = controller;
    setIsLoading(true);
    setError('');
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/addresses`,
        buildRequestInit({
          method: 'GET',
          signal: controller.signal,
        }),
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || `خطأ: ${response.status}`);
      }
      if (controller.signal.aborted) return;
      setAddresses(data?.data?.addresses ?? []);
      hasLoadedAddressesRef.current = true;
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err.message || 'فشل تحميل العناوين');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        if (addressesRequestRef.current === controller) addressesRequestRef.current = null;
      }
    }
  }, [baseUrl, buildRequestInit]);

  useEffect(() => {
    void fetchAddresses();
    return () => addressesRequestRef.current?.abort();
  }, [fetchAddresses]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const next = {};
    if (!form.country.trim()) next.country = 'مطلوب';
    if (!form.street.trim()) next.street = 'مطلوب';
    if (!form.city.trim()) next.city = 'مطلوب';
    if (!form.zip_code.trim()) next.zip_code = 'مطلوب';
    if (Object.keys(next).length) {
      setFieldErrors(next);
      setFormError('يرجى تعبئة الحقول المطلوبة');
      return;
    }
    setFieldErrors({});

    setIsSubmitting(true);
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/addresses`,
        buildRequestInit({
          method: 'POST',

          body: JSON.stringify(form),
        }),
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || `خطأ: ${response.status}`);
      }
      const created = data?.data?.address;
      if (created) {
        addressesRequestRef.current?.abort();
        addressesRequestRef.current = null;
        if (hasLoadedAddressesRef.current) {
          setAddresses((prev) => [...prev, created]);
        } else {
          await fetchAddresses();
        }
      } else {
        await fetchAddresses();
      }
      setForm(emptyForm);
    } catch (err) {
      setFormError(err.message || 'فشل إضافة العنوان');
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestDelete = (addressId) => {
    setPendingDeleteId(addressId);
  };

  const cancelDelete = () => {
    if (deletingId !== null) return;
    setPendingDeleteId(null);
  };

  const confirmDelete = async () => {
    if (pendingDeleteId == null) return;
    const addressId = pendingDeleteId;
    setDeletingId(addressId);
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/addresses/delete`,
        buildRequestInit({
          method: 'POST',

          body: JSON.stringify({ address_id: addressId }),
        }),
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || `خطأ: ${response.status}`);
      }
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      setPendingDeleteId(null);
    } catch (err) {
      setError(err.message || 'فشل حذف العنوان');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={styles.page}>
      <SectionHeader title="عناويني" subtitle="إدارة عناوين التوصيل" />

      {/* ── Address list ── */}
      <div className={styles.card}>
        <h3 className={styles.cardHeading}>
          <MapPin size={18} />
          العناوين المحفوظة
        </h3>

        {isLoading ? (
          <Skeleton variant="row" count={3} />
        ) : error ? (
          <p className={styles.errorMsg}>{error}</p>
        ) : addresses.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="لا توجد عناوين محفوظة"
            description="أضف عنوان توصيل لتسهيل عمليات الشراء القادمة."
          />
        ) : (
          <ul className={styles.list}>
            {addresses.map((address) => (
              <li key={address.id} className={styles.item}>
                <div className={styles.itemBody}>
                  <div className={styles.itemRow}>
                    <span className={styles.itemLabel}>البلد:</span>
                    <span className={styles.itemValue}>{address.country}</span>
                  </div>
                  <div className={styles.itemRow}>
                    <span className={styles.itemLabel}>المدينة:</span>
                    <span className={styles.itemValue}>{address.city}</span>
                  </div>
                  <div className={styles.itemRow}>
                    <span className={styles.itemLabel}>الشارع:</span>
                    <span className={styles.itemValue}>{address.street}</span>
                  </div>
                  <div className={styles.itemRow}>
                    <span className={styles.itemLabel}>الرمز البريدي:</span>
                    <span className={styles.itemValue}>{address.zip_code}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.deleteBtn}
                  onClick={() => requestDelete(address.id)}
                  disabled={deletingId === address.id}
                  aria-label="حذف العنوان"
                >
                  <Trash2 size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ── Add address form ── */}
      <div className={styles.card}>
        <h3 className={styles.cardHeading}>
          <Plus size={18} />
          إضافة عنوان جديد
        </h3>
        <form onSubmit={handleSubmit}>
          <div className={styles.twoCol}>
            <InputField
              label="البلد"
              name="country"
              placeholder="Syria"
              value={form.country}
              onChange={handleChange}
              disabled={isSubmitting}
              required
              error={fieldErrors.country}
            />
            <InputField
              label="المدينة"
              name="city"
              placeholder="Damascus"
              value={form.city}
              onChange={handleChange}
              disabled={isSubmitting}
              required
              error={fieldErrors.city}
            />
            <InputField
              label="الشارع"
              name="street"
              placeholder="Al Hamra Street"
              value={form.street}
              onChange={handleChange}
              disabled={isSubmitting}
              required
              error={fieldErrors.street}
            />
            <InputField
              label="الرمز البريدي"
              name="zip_code"
              placeholder="12345"
              value={form.zip_code}
              onChange={handleChange}
              disabled={isSubmitting}
              required
              error={fieldErrors.zip_code}
            />
          </div>

          {formError ? <p className={styles.errorMsg}>{formError}</p> : null}

          <Button
            variant="primary"
            type="submit"
            icon={<Plus size={16} />}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'جاري الإضافة...' : 'إضافة العنوان'}
          </Button>
        </form>
      </div>

      <ConfirmModal
        isOpen={pendingDeleteId !== null}
        onClose={cancelDelete}
        onConfirm={confirmDelete}
        title="حذف العنوان"
        message="حذف هذا العنوان؟"
        confirmLabel="حذف"
        cancelLabel="إلغاء"
        loading={deletingId !== null}
      />
    </div>
  );
}

// PROTOTYPE ONLY (#250): ?variant=A|B|C picks the design; the switcher shows in development.
const AddressesPageVariants = createVariantPage('addresses', [
  { key: 'A', name: { ar: 'القائمة الحالية', en: 'Current list' }, Component: AddressesPageA },
  { key: 'B', name: { ar: 'بطاقات وتحرير جانبي', en: 'Label tiles, side editor' }, Component: lazy(() => import('./prototype-250/addresses/AddressesB.jsx')) },
  { key: 'C', name: { ar: 'قائمة مضغوطة', en: 'Compact list' }, Component: lazy(() => import('./prototype-250/addresses/AddressesC.jsx')) },
], { states: true });

export function AddressesPage(props) {
  return <AddressesPageVariants {...props} />;
}

export default AddressesPage;
