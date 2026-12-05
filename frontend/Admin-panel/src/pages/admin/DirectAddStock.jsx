// The reviewer's immediate stock addition, offered from the Products tab header (owner decision on #130).
import { useEffect, useState } from 'react';
import { BadgeCheck, ImagePlus, Plus } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import { moneyText } from '../../../../shared/productRequestLabels.js';
import { describeApiError, directAddProductRequest, fetchProductRequestLocations, fetchProducts } from '../../api/adminApi.js';
import styles from './ProductRequestsManagement.module.css';

const INITIAL_DIRECT = { store_id: '', product_id: '', name: '', details: '', price: '', quantity: '' };

export default function DirectAddStock({ onAdded }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState('');
  const [directOpen, setDirectOpen] = useState(false);
  const [directMode, setDirectMode] = useState('existing');
  const [directForm, setDirectForm] = useState(INITIAL_DIRECT);
  const [directImage, setDirectImage] = useState(null);
  const [directBusy, setDirectBusy] = useState(false);

  useEffect(() => {
    if (!directOpen) return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchProducts(options), fetchProductRequestLocations(options)])
      .then(([productData, locationData]) => {
        const next = locationData?.locations ?? [];
        setProducts(productData?.products ?? []);
        setLocations(next);
        setDirectForm((current) => (current.store_id || !next.length ? current : { ...current, store_id: String(next[0].id) }));
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('DirectAddStock.load: cards or locations failed', { status: error?.status, message: error?.message });
        setLoadError(error);
      });
    return () => controller.abort();
  }, [directOpen]);

  const errorMessage = actionError || (loadError
    ? describeApiError(loadError, english ? 'Cards and locations could not be loaded.' : 'تعذّر تحميل البطاقات والمواقع')
    : '');

  function openDirectAdd() {
    setDirectForm({ ...INITIAL_DIRECT, store_id: locations[0] ? String(locations[0].id) : '' });
    setDirectMode('existing');
    setDirectImage(null);
    setActionError('');
    setDirectOpen(true);
  }

  function closeDirectAdd() {
    if (directBusy) return;
    setDirectOpen(false);
    setDirectForm(INITIAL_DIRECT);
    setDirectImage(null);
  }

  async function addDirectly(event) {
    event.preventDefault();
    setDirectBusy(true);
    setActionError('');
    let body;
    if (directMode === 'existing') {
      body = { store_id: Number(directForm.store_id), product_id: Number(directForm.product_id), quantity: Number(directForm.quantity) };
    } else {
      body = new FormData();
      body.append('store_id', directForm.store_id);
      body.append('name', directForm.name.trim());
      body.append('details', directForm.details.trim());
      body.append('price', directForm.price);
      body.append('quantity', directForm.quantity);
      if (directImage) body.append('image', directImage);
    }
    try {
      await directAddProductRequest(body);
      showToast({ message: english ? 'The quantity was added to the selected location.' : 'أُضيفت الكمية إلى الموقع المختار', type: 'success' });
      setDirectOpen(false);
      setDirectForm(INITIAL_DIRECT);
      setDirectImage(null);
      onAdded?.();
    } catch (error) {
      console.error('DirectAddStock.addDirectly: direct stock addition failed', {
        storeId: directForm.store_id,
        productId: directForm.product_id || null,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422
        ? (english ? 'Check the location, quantity, and card details.' : 'راجع الموقع والكمية وبيانات البطاقة.')
        : describeApiError(error, english ? 'The quantity could not be added.' : 'تعذّرت إضافة الكمية'));
    } finally {
      setDirectBusy(false);
    }
  }

  return (
    <>
      <HubActions>
        <Button icon={Plus} onClick={openDirectAdd}>{english ? 'Direct stock addition' : 'إضافة مباشرة'}</Button>
      </HubActions>
      <Modal isOpen={directOpen} onClose={closeDirectAdd} title={english ? 'Add and approve stock for a location' : 'إضافة واعتماد بضاعة لموقع'} closeLabel={english ? 'Close' : 'إغلاق'} dir={english ? 'ltr' : 'rtl'} size="lg" closeOnBackdrop={!directBusy} footer={<div className={styles.modalFooter}><span>{english ? 'Immediate approval adds the quantity to the selected location only.' : 'الاعتماد الفوري يضيف الكمية للموقع المختار فقط.'}</span><div><Button variant="ghost" onClick={closeDirectAdd} disabled={directBusy}>{english ? 'Cancel' : 'إلغاء'}</Button><Button type="submit" form="admin-direct-add" icon={BadgeCheck} loading={directBusy}>{english ? 'Add and approve' : 'إضافة واعتماد'}</Button></div></div>}>
        <form id="admin-direct-add" className={styles.directForm} onSubmit={addDirectly}>
          <label>{english ? 'Location' : 'الموقع'}<select required value={directForm.store_id} onChange={(event) => setDirectForm((current) => ({ ...current, store_id: event.target.value }))}><option value="">{english ? 'Choose a store or the warehouse' : 'اختر متجرًا أو مستودعًا'}</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}{location.kind === 'warehouse' ? (english ? ' · Warehouse' : ' · مستودع') : ''}</option>)}</select></label>
          <label>{english ? 'Card type' : 'نوع البطاقة'}<select value={directMode} onChange={(event) => { setDirectMode(event.target.value); setDirectForm((current) => ({ ...INITIAL_DIRECT, store_id: current.store_id })); }}><option value="existing">{english ? 'Approved card' : 'بطاقة معتمدة'}</option><option value="new">{english ? 'New card' : 'بطاقة جديدة'}</option></select></label>
          {directMode === 'existing' ? <label className={styles.wideField}>{english ? 'Product' : 'الصنف'}<select required value={directForm.product_id} onChange={(event) => setDirectForm((current) => ({ ...current, product_id: event.target.value }))}><option value="">{english ? 'Choose a card' : 'اختر بطاقة'}</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {moneyText(product.price, english)}</option>)}</select></label> : <>
            <label>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={directForm.name} onChange={(event) => setDirectForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label>{english ? 'Approved price' : 'السعر المعتمد'}<input required type="number" min="0" step="0.01" value={directForm.price} onChange={(event) => setDirectForm((current) => ({ ...current, price: event.target.value }))} /></label>
            <label className={styles.wideField}>{english ? 'Material and specifications' : 'المادة والمواصفات'}<textarea required rows={3} value={directForm.details} onChange={(event) => setDirectForm((current) => ({ ...current, details: event.target.value }))} /></label>
            <label className={`${styles.upload} ${styles.wideField}`}><ImagePlus size={18} aria-hidden="true" />{english ? 'Card photo' : 'صورة البطاقة'}<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDirectImage(event.target.files?.[0] || null)} /></label>
          </>}
          <label>{english ? 'Quantity' : 'الكمية'}<input required type="number" min="1" step="1" value={directForm.quantity} onChange={(event) => setDirectForm((current) => ({ ...current, quantity: event.target.value }))} /></label>
          {errorMessage ? <p className={`${styles.error} ${styles.wideField}`} role="alert">{errorMessage}</p> : null}
        </form>
      </Modal>
    </>
  );
}
