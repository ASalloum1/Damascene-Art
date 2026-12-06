// The approved #86 add window for the stores manager (ProductIntakeDialogPrototype, commit 24c50983): a new card
// from the header's "Add Product", or a batch for an existing card from its row menu, added and approved at once
// into the chosen location. A new card's photos use the approved #98 draft gallery (design A,
// `prototype/product-multi-images` @ e13c4f18): 1 to 5 photos, the order as arranged and an independent primary.
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, QrCode } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { productCode } from '../../../../shared/productCode.mjs';
import { moneyText } from '../../../../shared/productRequestLabels.js';
import '../../../../shared/approvedRestockTheme.css';
import intake from '../../../../shared/productIntake.module.css';
import ProductGalleryDraftEditor from '../../../../shared/ProductGalleryDraftEditor.jsx';
import DraftMarketingScene from '../../../../shared/DraftMarketingScene.jsx';
import { addDraftSceneToImages, directAddGalleryFields, draftGallerySubmission } from '../../../../shared/productGallery.mjs';
import * as sceneMarketingApi from '../../api/sceneMarketingApi.js';
import { describeApiError, directAddProductRequest, fetchProductRequestLocations } from '../../api/adminApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import QrCodePreview from '../../components/products/QrCodePreview.jsx';
import styles from './ProductRequestsManagement.module.css';

const INITIAL = { store_id: '', name: '', details: '', price: '', quantity: '' };

/** @param product the existing card for a batch, or null for a new card */
export default function DirectAddStock({ product = null, onClose, onAdded }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [locations, setLocations] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(INITIAL);
  const [images, setImages] = useState([]);
  const [qrEnabled, setQrEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetchProductRequestLocations({ signal: controller.signal })
      .then((data) => {
        const next = data?.locations ?? [];
        setLocations(next);
        setForm((current) => (current.store_id || !next.length ? current : { ...current, store_id: String(next[0].id) }));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('DirectAddStock.load: locations failed', { status: error?.status, message: error?.message });
        setLoadError(error);
      });
    return () => controller.abort();
  }, []);

  const changeImages = (next) => {
    setImages(next);
    if (next.length) setActionError('');
  };

  // «مشهد تسويقي» (#131): an explicit «إضافة إلى المعرض» appends the scene last, never primary.
  const addScene = (sceneImage) => {
    const result = addDraftSceneToImages(images, sceneImage);
    if (result.added) changeImages(result.nextImages);
    return result;
  };

  const change = (field) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [field]: value }));
  };

  async function submit(event) {
    event.preventDefault();
    const gallery = product ? null : draftGallerySubmission(images);
    if (gallery && gallery.files.length === 0) {
      setActionError(english ? 'Add at least one photo to create this product.' : 'أضف صورة واحدة على الأقل لإنشاء المنتج.');
      return;
    }
    setBusy(true);
    setActionError('');
    let body;
    if (product) {
      body = { store_id: Number(form.store_id), product_id: product.id, quantity: Number(form.quantity) };
    } else {
      body = new FormData();
      body.append('store_id', form.store_id);
      body.append('name', form.name.trim());
      body.append('details', form.details.trim());
      body.append('price', form.price);
      body.append('quantity', form.quantity);
      body.append('qr_enabled', qrEnabled ? '1' : '0');
      directAddGalleryFields(gallery).forEach(([key, value]) => body.append(key, value));
    }
    try {
      const result = await directAddProductRequest(body);
      // ADR 0011: the card exists, but its approved scene still awaits publication.
      if (result?.request?.scene_publication_pending) {
        showToast({ message: english ? 'The product was added, but its marketing scene could not be published yet. Add it again from «Edit Card».' : 'أُضيف الصنف، لكن تعذّر نشر المشهد التسويقي بعد. أضفه مجدداً من «تعديل البطاقة».', type: 'warning' });
      } else {
        showToast({ message: english ? 'The quantity was added to the selected location.' : 'أُضيفت الكمية إلى الموقع المختار', type: 'success' });
      }
      onAdded?.();
      onClose();
    } catch (error) {
      console.error('DirectAddStock.submit: direct stock addition failed', { storeId: form.store_id, productId: product?.id ?? null, status: error?.status });
      setActionError(error?.status === 422
        ? (english ? 'Check the location, quantity, and card details.' : 'راجع الموقع والكمية وبيانات البطاقة.')
        : describeApiError(error, english ? 'The quantity could not be added.' : 'تعذّرت إضافة الكمية'));
    } finally {
      setBusy(false);
    }
  }

  const errorMessage = actionError || (loadError ? describeApiError(loadError, english ? 'Locations could not be loaded.' : 'تعذّر تحميل المواقع') : '');
  const code = product ? product.qr_code : 'QR-DA-XXX';
  const showQr = product ? Boolean(product.qr_code) : qrEnabled;

  return (
    <Modal
      variant="approved-restock"
      isOpen
      onClose={busy ? undefined : onClose}
      title={product ? (english ? 'Add Batch to Existing Product' : 'إضافة دفعة لصنف موجود') : (english ? 'Add New Product' : 'إضافة صنف جديد')}
      closeLabel={english ? 'Close' : 'إغلاق'}
      dir={english ? 'ltr' : 'rtl'}
      size="lg"
      closeOnBackdrop={!busy}
      footer={(
        <div className={styles.modalFooter}>
          <span>{english ? 'Direct addition to selected location' : 'إضافة مباشرة إلى الموقع المحدّد'}</span>
          <div><Button type="submit" form="admin-direct-add" icon={english ? ArrowRight : ArrowLeft} iconPosition="end" loading={busy}>{english ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة'}</Button></div>
        </div>
      )}
    >
      <form id="admin-direct-add" className={`${styles.directForm} ${intake.intakeWindow}`} onSubmit={submit}>
        {product ? (
          <div className={`${intake.selectedProduct} ${styles.wideField}`}>
            {product.image ? <img className={intake.selectedImage} src={resolveImageUrl(product.image)} alt={product.name} /> : null}
            <div><strong>{product.name}</strong><p dir="ltr">{productCode(product.id)} · {moneyText(product.price, english)}</p><span>{product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</span></div>
          </div>
        ) : (
          <>
            <div className={styles.wideField}><ProductGalleryDraftEditor images={images} onChange={changeImages} required busy={busy} productName={form.name.trim()} /></div>
            <div className={styles.wideField}><DraftMarketingScene images={images} onAddScene={addScene} api={sceneMarketingApi} english={english} busy={busy} /></div>
            <label>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={form.name} onChange={change('name')} /></label>
            <label>{english ? 'Approved price' : 'السعر المعتمد'}<input required type="number" min="0" step="0.01" value={form.price} onChange={change('price')} /></label>
            <label className={styles.wideField}>{english ? 'Material and specifications' : 'المادة والمواصفات'}<textarea required rows={3} value={form.details} onChange={change('details')} /></label>
          </>
        )}
        <label>{english ? 'Quantity' : 'الكمية'}<input required type="number" min="1" step="1" value={form.quantity} onChange={change('quantity')} /></label>
        <label>{english ? 'Location' : 'الموقع'}<select required value={form.store_id} onChange={change('store_id')}><option value="">{english ? 'Choose a store or the warehouse' : 'اختر متجرًا أو مستودعًا'}</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}{location.kind === 'warehouse' ? (english ? ' · Warehouse' : ' · مستودع') : ''}</option>)}</select></label>
        <section className={`${intake.qrOptionCard} ${styles.wideField}`} aria-labelledby="admin-qr-heading">
          <div className={intake.qrOptionHeader}>
            <div className={intake.qrOptionTitle}><QrCode size={19} aria-hidden="true" /><div><h3 id="admin-qr-heading">{english ? 'Shared Product QR Code (Optional)' : 'رمز QR مشترك للصنف (اختياري)'}</h3><small>{english ? 'One code is shared across all units for POS scanning and label printing.' : 'رمز واحد مشترك بين كل وحدات الصنف لمسح البيع الحضوري وطباعة الملصقات.'}</small></div></div>
            {product
              ? <span className={intake.qrOptionToggle} aria-pressed={Boolean(product.qr_code)}>{product.qr_code ? (english ? 'Enabled' : 'مفعّل') : (english ? 'Not enabled' : 'غير مفعّل')}</span>
              : <button type="button" className={intake.qrOptionToggle} aria-pressed={qrEnabled} onClick={() => setQrEnabled((enabled) => !enabled)}>{qrEnabled ? (english ? 'Enabled' : 'مفعّل') : (english ? 'Enable QR' : 'تفعيل QR')}</button>}
          </div>
          {showQr ? <div className={intake.qrOptionPreview}><QrCodePreview value={code} size={68} className={intake.qrPreviewImage} label={english ? 'QR label example' : 'مثال رمز QR للملصق'} /><bdi className={intake.qrCodeBadgeLarge}>{code}</bdi></div> : null}
        </section>
        {errorMessage ? <p className={`${styles.error} ${styles.wideField}`} role="alert">{errorMessage}</p> : null}
      </form>
    </Modal>
  );
}
