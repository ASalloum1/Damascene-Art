import { useCallback, useRef, useState } from 'react';
import { draftChanged } from '../../../../shared/draftChanged.mjs';
import ProductEditDialog from '../../../../shared/ProductEditDialog.jsx';
import { productFieldErrors } from '../../../../shared/productFieldErrors.js';
import Tabs from '../../components/ui/Tabs.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { describeApiError, updateProduct } from '../../api/adminApi.js';
import AdminCardGallery from './AdminCardGallery.jsx';
import { labelUi } from './AdminQrLabels.jsx';

/**
 * The #98 photo gallery and «مشهد تسويقي» save immediately.
 * The form saves the name, specifications, price and category together.
 * It opens over the tab it was asked for in, the catalog or the stock, and closes back to it.
 */
export default function EditCardDialog({ product, categories, english, theme, onClose, onSaved }) {
  const [opened] = useState({
    name: product.name ?? '',
    name_en: product.name_en ?? '',
    details: product.details ?? '',
    details_en: product.details_en ?? '',
    price: String(product.price ?? ''),
    max_quantity_per_order: String(product.max_quantity_per_order ?? ''),
    category_id: product.category?.id ? String(product.category.id) : '',
  });
  const [form, setForm] = useState(opened);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const { showToast } = useToast();
  const galleryChangedRef = useRef(false);
  const markGalleryChanged = useCallback(() => { galleryChangedRef.current = true; }, []);
  // Photo edits are saved as they happen, so the catalog refreshes its primary photo even without «حفظ».
  const close = () => {
    if (galleryChangedRef.current) onSaved();
    onClose();
  };
  const change = (field, value) => {
    setErrors((current) => ({ ...current, [field]: null }));
    setForm((current) => ({ ...current, [field]: value }));
  };

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await updateProduct(product.id, {
        name: form.name.trim(),
        name_en: form.name_en.trim(),
        details: form.details.trim(),
        details_en: form.details_en.trim(),
        price: Number(form.price),
        max_quantity_per_order: form.max_quantity_per_order || null,
        category_id: form.category_id ? Number(form.category_id) : null,
      });
      onSaved();
      onClose();
    } catch (saveError) {
      console.error('EditCardDialog.save: product update failed', { productId: product.id, status: saveError?.status });
      const invalid = productFieldErrors(saveError, english);
      setErrors(invalid);
      if (!Object.keys(invalid).length) showToast({ type: 'error', message: describeApiError(saveError, english ? 'The card could not be saved.' : 'تعذّر حفظ البطاقة.') });
      return invalid;
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProductEditDialog
      Tabs={Tabs}
      ui={labelUi} english={english} theme={theme} selected={product} draft={form}
      change={change} errors={errors} edited={draftChanged(form, opened)} onClose={close} onSubmit={save} busy={busy} withEnglish
      categories={categories}
    >
      <AdminCardGallery product={product} onGalleryChanged={markGalleryChanged} />
    </ProductEditDialog>
  );
}
