import { useEffect, useState } from 'react';
import Tabs from '../../components/ui/Tabs.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import '../../../../shared/approvedRestockTheme.css';
import ProductGalleryDraftEditor from '../../../../shared/ProductGalleryDraftEditor.jsx';
import DraftMarketingScene from '../../../../shared/DraftMarketingScene.jsx';
import { addDraftSceneToImages, directAddGalleryFields, draftGallerySubmission, requiredPhotoMessage } from '../../../../shared/productGallery.mjs';
import { directAddResultToast } from '../../../../shared/sceneSource.mjs';
import * as sceneMarketingApi from '../../api/sceneMarketingApi.js';
import { describeApiError, directAddProductRequest, fetchAdminCategories, fetchProductRequestLocations } from '../../api/adminApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';

import ProductIntakeDialog, { FieldError } from '../../../../shared/ProductIntakeDialog.jsx';
import { draftChanged } from '../../../../shared/draftChanged.mjs';
import { productFieldErrors } from '../../../../shared/productFieldErrors.js';
import { labelUi } from './AdminQrLabels.jsx';

const INITIAL = { store_id: '', category_id: '', name: '', name_en: '', details: '', price: '', quantity: '', max_quantity_per_order: '' };

/** @param product the existing card for a batch, or null for a new card */
export default function DirectAddStock({ product = null, onClose, onAdded }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [locations, setLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState(INITIAL);
  const [images, setImages] = useState([]);
  const [qrEnabled, setQrEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchProductRequestLocations({ signal: controller.signal }),
      product ? Promise.resolve(null) : fetchAdminCategories({ signal: controller.signal }).catch(() => null),
    ])
      .then(([data, catData]) => {
        if (controller.signal.aborted) return;
        const next = data?.locations ?? [];
        setLocations(next);
        setLoadError(!next.length);
        setForm((current) => (current.store_id || !next.length ? current : { ...current, store_id: String(next[0].id) }));
        if (catData?.categories) setCategories(catData.categories);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('DirectAddStock.load: locations failed', { status: error?.status });
        setLoadError(true);
      });
    return () => controller.abort();
  }, [attempt, product]);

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

  const change = (field, value) => {
    setErrors((current) => ({ ...current, [field]: null }));
    setForm((current) => ({ ...current, [field]: value }));
  };

  async function submit(event) {
    event.preventDefault();
    const gallery = product ? null : draftGallerySubmission(images);
    if (gallery && gallery.files.length === 0) {
      setActionError(requiredPhotoMessage(english));
      return { photos: true };
    }
    setErrors({});
    setBusy(true);
    setActionError('');
    let body;
    if (product) {
      body = { store_id: Number(form.store_id), product_id: product.id, quantity: Number(form.quantity) };
    } else {
      body = new FormData();
      body.append('store_id', form.store_id);
      if (form.category_id) body.append('category_id', form.category_id);
      body.append('name', form.name.trim());
      body.append('name_en', form.name_en.trim());
      body.append('details', form.details.trim());
      body.append('price', form.price);
      body.append('max_quantity_per_order', form.max_quantity_per_order);
      body.append('quantity', form.quantity);
      body.append('qr_enabled', qrEnabled ? '1' : '0');
      directAddGalleryFields(gallery).forEach(([key, value]) => body.append(key, value));
    }
    try {
      const result = await directAddProductRequest(body);
      // ADR 0011: the card may exist while its approved scene still awaits publication.
      showToast(directAddResultToast(result, { english, success: product
        ? { en: 'The quantity was added to the selected location.', ar: 'أُضيفت الكمية إلى الموقع المختار' }
        : { en: 'The product was added with its quantity.', ar: 'أُضيف المنتج مع كميته' } }));
      onAdded?.();
      onClose();
    } catch (error) {
      console.error('DirectAddStock.submit: direct stock addition failed', { storeId: form.store_id, productId: product?.id ?? null, status: error?.status });
      const invalid = productFieldErrors(error, english);
      setErrors(invalid);
      if (!Object.keys(invalid).length) showToast({ type: 'error', message: error?.status === 422
        ? (english ? 'Check the location, quantity, and card details.' : 'راجع الموقع والكمية وبيانات البطاقة.')
        : describeApiError(error, english ? 'The quantity could not be added.' : 'تعذّرت إضافة الكمية') });
      return invalid;
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProductIntakeDialog
      Tabs={Tabs}
      ui={labelUi} english={english} selected={product} imageSrc={product && resolveImageUrl(product.image)}
      draft={form} change={change} errors={errors} busy={busy} onSubmit={submit} onClose={onClose}
      // The first location is filled in for the admin, so the place alone is nothing typed.
      edited={images.length > 0 || draftChanged(form, { ...INITIAL, store_id: form.store_id })}
      footerNote={english ? 'Direct addition to selected location' : 'إضافة مباشرة إلى الموقع المحدّد'}
      submitLabel={english ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة'}
      locations={locations} loadError={loadError} retry={() => { setLoadError(false); setAttempt((value) => value + 1); }}
      qrEnabled={qrEnabled} setQrEnabled={setQrEnabled} withEnglishName theme={preferences.theme}
      categories={categories}
    >
      <ProductGalleryDraftEditor images={images} onChange={changeImages} required busy={busy} productName={form.name.trim()} />
      <FieldError message={actionError} />
      <DraftMarketingScene images={images} onAddScene={addScene} api={sceneMarketingApi} english={english} busy={busy} />
    </ProductIntakeDialog>
  );
}
