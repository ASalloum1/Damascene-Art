// The Online Manager's immediate stock addition, offered from the Products tab header (owner decision on #130).
import { useMemo, useState } from 'react';
import { BadgeCheck, ImagePlus, Plus } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { HubActions } from '../../../shared/ProductsHubChrome.jsx';
import { moneyText } from '../../../shared/productRequestLabels.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import styles from './ProductRequestsPage.module.css';

const INITIAL_DIRECT = { product_id: '', name: '', details: '', price: '', quantity: '' };

export default function OnlineDirectAdd({ onAdded }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const productsResource = useStoreResource('products');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [actionError, setActionError] = useState('');
  const [directOpen, setDirectOpen] = useState(false);
  const [directMode, setDirectMode] = useState('existing');
  const [directForm, setDirectForm] = useState(INITIAL_DIRECT);
  const [directImage, setDirectImage] = useState(null);
  const [directBusy, setDirectBusy] = useState(false);

  function closeDirect() {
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
      body = { product_id: Number(directForm.product_id), quantity: Number(directForm.quantity) };
    } else {
      body = new FormData();
      body.append('name', directForm.name.trim());
      body.append('details', directForm.details.trim());
      body.append('price', directForm.price);
      body.append('quantity', directForm.quantity);
      if (directImage) body.append('image', directImage);
    }
    try {
      await request('directAddProductRequest', body);
      showToast({ message: english ? 'The quantity was added to the Online store.' : 'أُضيفت الكمية مباشرة إلى متجر الأونلاين', type: 'success' });
      setDirectOpen(false);
      setDirectForm(INITIAL_DIRECT);
      setDirectImage(null);
      onAdded?.();
    } catch (error) {
      console.error('OnlineDirectAdd.addDirectly: direct stock addition failed', {
        productId: directForm.product_id || null,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422
        ? (english ? 'Check the quantity and card details.' : 'راجع الكمية وبيانات البطاقة.')
        : (english ? 'The quantity could not be added. Refresh the page and try again.' : 'تعذّر إضافة الكمية. حدّث الصفحة وحاول مجددًا.'));
    } finally {
      setDirectBusy(false);
    }
  }

  return (
    <>
      <HubActions>
        <Button icon={Plus} onClick={() => { setDirectForm(INITIAL_DIRECT); setDirectMode('existing'); setActionError(''); setDirectOpen(true); }}>{english ? 'Direct stock addition' : 'إضافة مباشرة للأونلاين'}</Button>
      </HubActions>
      <Modal isOpen={directOpen} onClose={closeDirect} title={english ? 'Add stock directly to the Online store' : 'إضافة بضاعة مباشرة إلى متجر الأونلاين'} closeLabel={english ? 'Close' : 'إغلاق'} dir={english ? 'ltr' : 'rtl'} size="lg" closeOnBackdrop={!directBusy} footer={<div className={styles.modalFooter}><span>{english ? 'Immediate approval adds the quantity to the Online store only.' : 'سيسجل القرار فورًا في رصيد متجر الأونلاين.'}</span><div><Button variant="ghost" onClick={closeDirect} disabled={directBusy}>{english ? 'Cancel' : 'إلغاء'}</Button><Button type="submit" form="online-direct-add" icon={BadgeCheck} loading={directBusy}>{english ? 'Add and approve' : 'إضافة واعتماد'}</Button></div></div>}>
        <form id="online-direct-add" className={styles.directForm} onSubmit={addDirectly}>
          <label>{english ? 'Card type' : 'نوع البطاقة'}<select value={directMode} onChange={(event) => { setDirectMode(event.target.value); setDirectForm(INITIAL_DIRECT); }}><option value="existing">{english ? 'Approved card' : 'بطاقة معتمدة'}</option><option value="new">{english ? 'New card' : 'بطاقة جديدة'}</option></select></label>
          {directMode === 'existing' ? <label>{english ? 'Product' : 'الصنف'}<select required value={directForm.product_id} onChange={(event) => setDirectForm((current) => ({ ...current, product_id: event.target.value }))}><option value="">{english ? 'Choose a card' : 'اختر بطاقة'}</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {moneyText(product.price, english)}</option>)}</select></label> : <>
            <label>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={directForm.name} onChange={(event) => setDirectForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label>{english ? 'Material and specifications' : 'المادة والمواصفات'}<textarea required rows={3} value={directForm.details} onChange={(event) => setDirectForm((current) => ({ ...current, details: event.target.value }))} /></label>
            <label>{english ? 'Approved price' : 'السعر المعتمد'}<input required type="number" min="0" step="0.01" value={directForm.price} onChange={(event) => setDirectForm((current) => ({ ...current, price: event.target.value }))} /></label>
            <label className={styles.upload}><ImagePlus size={18} aria-hidden="true" />{english ? 'Card photo' : 'صورة البطاقة'}<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDirectImage(event.target.files?.[0] || null)} /></label>
          </>}
          <label>{english ? 'Quantity' : 'الكمية'}<input required type="number" min="1" step="1" value={directForm.quantity} onChange={(event) => setDirectForm((current) => ({ ...current, quantity: event.target.value }))} /></label>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
        </form>
      </Modal>
    </>
  );
}
