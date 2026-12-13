// Stores manager's Products tab, ported from the approved #86 prototype (ProductsManagementIntegrationPrototype,
// commit 24c50983, "stores" role): filters, the table or grid with every location's stock, online visibility
// (#59 comment 7133954258), the row menu, the details window and the store visibility section. Deleting and
// disabling a card, which the prototype menu does not show, stay in the row menu so no working action is lost.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Eye, Grid2X2, List, Package, Pencil, Plus, QrCode, Trash2, Truck } from 'lucide-react';
import ProductCatalog from '../../../../shared/ProductCatalog.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import FilterBar from '../../components/ui/FilterBar.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  deleteProduct,
  describeApiError,
  fetchCategories,
  fetchOnlineCatalog,
  fetchProducts,
  fetchStockTransfers,
  fetchStores,
  updateProduct,
  updateProductStatus,
} from '../../api/adminApi.js';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { QrBatchDialog, QrSelectionBar, QrSingleDialog } from './AdminQrLabels.jsx';
import qrStyles from './AdminQrLabels.module.css';
import '../../../../shared/approvedRestockTheme.css';
import AdminCardGallery from './AdminCardGallery.jsx';
import AdminProductDetails from './AdminProductDetails.jsx';
import { adminCatalogRows, sourceName, useAdminOnlineVisibility } from './adminOnlineVisibility.js';
import DirectAddStock from './DirectAddStock.jsx';
import styles from './ProductRequestsManagement.module.css';

// The delete refusals are two sentences each; the default 4 s toast is too short to read them.
const DELETE_REFUSAL_TOAST_MS = 8000;
const QR_CLASSES = { cluster: qrStyles.qrRowActions, button: qrStyles.quickQrIconBtn, active: qrStyles.quickQrIconBtnActive };
const UI = { ActionMenu, Badge, DataTable, FilterBar };

/**
 * Why the server kept a card (#243): `BackofficeService::deleteProduct` answers 422 on `product` while a stock
 * transfer of the card is open, and 409 while photos from a product request are still being published to it.
 */
function deleteFailureMessage(error, english) {
  const failed = english ? 'The card could not be deleted.' : 'تعذّر حذف البطاقة.';
  return apiErrorMessage(error, {
    lang: english ? 'en' : 'ar',
    byField: {
      product: english
        ? 'This card has a stock transfer that is not finished. Finish the transfer in the Transfers tab, then try again.'
        : 'لا يمكن حذف البطاقة ما دام لها تحويل مخزون لم يكتمل. أنهِ التحويل من تبويب «التحويلات» ثم أعد المحاولة.',
    },
    byStatus: {
      409: english
        ? 'Photos from a product request are still being published to this card, so it cannot be deleted yet. Try again once they are published.'
        : 'صور هذه البطاقة من طلب منتج لم يكتمل نشرها بعد، فلا يمكن حذفها الآن. أعد المحاولة بعد اكتمال النشر.',
      422: failed,
    },
    fallback: failed,
  });
}

/**
 * The approved edit window: the #98 photo gallery and «مشهد تسويقي» (saved at once), then name, specifications
 * and price, plus the card's store and category the Admin also owns.
 */
function EditCardDialog({ product, stores, categories, english, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: product.name ?? '',
    details: product.details ?? '',
    price: String(product.price ?? ''),
    store_id: product.store?.id ? String(product.store.id) : '',
    category_id: product.category?.id ? String(product.category.id) : '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const galleryChangedRef = useRef(false);
  const markGalleryChanged = useCallback(() => { galleryChangedRef.current = true; }, []);
  // Photo edits are saved as they happen, so the catalog refreshes its primary photo even without «حفظ».
  const close = () => {
    if (galleryChangedRef.current) onSaved();
    onClose();
  };
  const change = (field) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [field]: value, ...(field === 'store_id' ? { category_id: '' } : null) }));
  };
  const storeCategories = categories.filter((category) => String(category.store_id) === form.store_id);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await updateProduct(product.id, {
        name: form.name.trim(),
        details: form.details.trim(),
        price: Number(form.price),
        ...(form.store_id ? { store_id: Number(form.store_id) } : {}),
        ...(form.category_id ? { category_id: Number(form.category_id) } : {}),
      });
      onSaved();
      onClose();
    } catch (saveError) {
      console.error('EditCardDialog.save: product update failed', { productId: product.id, status: saveError?.status });
      setError(describeApiError(saveError, english ? 'The card could not be saved.' : 'تعذّر حفظ البطاقة.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      variant="approved-restock"
      isOpen
      onClose={busy ? undefined : close}
      title={`${english ? 'Edit Card' : 'تعديل البطاقة'}: ${product.name}`}
      closeLabel={english ? 'Close' : 'إغلاق'}
      dir={english ? 'ltr' : 'rtl'}
      size="lg"
      footer={(
        <div className={styles.modalFooter}>
          <span>{english ? 'Direct edit saves immediately to the shared product card and its photos.' : 'التعديل المباشر يحدّث بطاقة الصنف المشتركة وصوره فوراً.'}</span>
          <div><Button type="submit" form="admin-edit-card" icon={Pencil} loading={busy}>{english ? 'Save Changes' : 'حفظ التغييرات'}</Button></div>
        </div>
      )}
    >
      <form id="admin-edit-card" className={styles.directForm} onSubmit={save}>
        <div className={styles.wideField}><AdminCardGallery product={product} onGalleryChanged={markGalleryChanged} /></div>
        <label>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={form.name} onChange={change('name')} /></label>
        <label>{english ? 'Price' : 'السعر'}<input required type="number" min="0" step="0.01" value={form.price} onChange={change('price')} /></label>
        <label className={styles.wideField}>{english ? 'Material and specifications' : 'المادة والمواصفات'}<textarea rows={3} value={form.details} onChange={change('details')} /></label>
        <label>{english ? 'Store' : 'المتجر'}<select value={form.store_id} onChange={change('store_id')}><option value="">{english ? 'Choose a store' : 'اختر المتجر'}</option>{stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
        <label>{english ? 'Category' : 'التصنيف'}<select value={form.category_id} onChange={change('category_id')}><option value="">{english ? 'Choose a category' : 'اختر التصنيف'}</option>{storeCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        {error ? <p className={`${styles.error} ${styles.wideField}`} role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

export default function AdminCatalog({ onProductAction, productAction = null }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [view, setView] = useState('table');
  const [detailsId, setDetailsId] = useState(null);
  const [addFor, setAddFor] = useState(undefined);
  // An edit chosen in the inventory tab's details window opens here.
  const [editId, setEditId] = useState(() => (productAction?.action === 'edit' ? productAction.id : null));
  const [deleteId, setDeleteId] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedQrIds, setSelectedQrIds] = useState([]);
  const [qrReviewOpen, setQrReviewOpen] = useState(false);
  const [singleQrId, setSingleQrId] = useState(null);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchProducts(options), fetchStockTransfers(options), fetchOnlineCatalog(options), fetchStores(options), fetchCategories(options)])
      .then(([catalog, stock, online, stores, categories]) => {
        setData({ products: catalog?.products ?? [], stock: stock ?? {}, online: online ?? {}, stores: stores?.stores ?? [], categories: categories?.categories ?? [] });
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('AdminCatalog.load: catalog failed', { status: error?.status, message: error?.message });
        setLoadError(error);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const rows = useMemo(() => (data ? adminCatalogRows(data.products, data.stock, data.online) : []), [data]);
  const storeSources = useMemo(() => (data?.online.sources ?? []).map((source) => ({ ...source, name: sourceName(source, false), nameEn: sourceName(source, true) })), [data]);

  const visibility = useAdminOnlineVisibility({ english, reload });
  const { run, busyKey } = visibility;

  const actions = (product) => [
    { label: english ? 'View Product' : 'عرض الصنف', icon: Eye, onClick: () => setDetailsId(product.id) },
    { label: english ? 'Print QR Labels' : 'طباعة ملصقات QR', icon: QrCode, disabled: !product.qr_code, onClick: () => setSingleQrId(product.id) },
    { label: english ? 'Add Batch' : 'إضافة دفعة', icon: Plus, onClick: () => setAddFor(product) },
    { label: english ? 'Edit Card' : 'تعديل البطاقة', icon: Pencil, onClick: () => setEditId(product.id) },
    { label: english ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => onProductAction?.('transfer', product.id) },
    {
      label: product.status === 'hidden' ? (english ? 'Enable Card' : 'تفعيل البطاقة') : (english ? 'Disable Card' : 'تعطيل البطاقة'),
      icon: Ban,
      onClick: () => run(`status-${product.id}`, () => updateProductStatus(product.id, product.status === 'hidden' ? 'active' : 'hidden'), english ? 'The card status could not be changed.' : 'تعذّر تغيير حالة البطاقة.'),
    },
    { label: english ? 'Delete' : 'حذف', icon: Trash2, danger: true, onClick: () => setDeleteId(product.id) },
  ];

  const selectedQrProducts = useMemo(() => {
    const selected = new Set(selectedQrIds);
    return rows.filter((product) => selected.has(product.id) && product.qr_code);
  }, [rows, selectedQrIds]);

  function toggleQrSelection(product) {
    if (!product.qr_code) return;
    setSelectedQrIds((current) => (current.includes(product.id) ? current.filter((id) => id !== product.id) : [...current, product.id]));
  }

  const details = rows.find((product) => product.id === detailsId) ?? null;
  const editing = rows.find((product) => product.id === editId) ?? null;
  const deleting = rows.find((product) => product.id === deleteId) ?? null;
  const singleQrProduct = rows.find((product) => product.id === singleQrId && product.qr_code) ?? null;

  function closeDelete() {
    if (deleteBusy) return;
    setDeleteId(null);
  }

  // «حُذف» only after the server deleted the card (#243). A refusal is an operation error: the window closes and
  // the app's toast gives the reason (owner decisions 17.3 and Q52), long enough to read the two refusals.
  async function confirmDelete() {
    const product = deleting;
    if (!product) return;
    setDeleteBusy(true);
    try {
      await deleteProduct(product.id);
    } catch (error) {
      console.error('AdminCatalog.confirmDelete: product delete refused', { productId: product.id, status: error?.status });
      setDeleteId(null);
      showToast({ message: deleteFailureMessage(error, english), type: 'error', duration: DELETE_REFUSAL_TOAST_MS });
      return;
    } finally {
      setDeleteBusy(false);
    }
    setDeleteId(null);
    showToast({ message: english ? `${product.name} was deleted.` : `حُذف ${product.name}`, type: 'success' });
    reload();
  }

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      <HubActions>
        <div role="group" aria-label={english ? 'Product view' : 'طريقة عرض المنتجات'}>
          <button type="button" aria-label={english ? 'Table view' : 'عرض الجدول'} aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={18} /></button>
          <button type="button" aria-label={english ? 'Grid view' : 'عرض الشبكة'} aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={18} /></button>
        </div>
        <Button icon={Plus} onClick={() => setAddFor(null)}>{english ? 'Add Product' : 'إضافة منتج'}</Button>
      </HubActions>

      {loadError ? <p className={styles.error} role="alert">{describeApiError(loadError, english ? 'Products could not be loaded.' : 'تعذّر تحميل المنتجات')}</p> : null}
      {!data && !loadError ? <div className={styles.loading} role="status">{english ? 'Loading products...' : 'جاري تحميل المنتجات...'}</div> : null}
      {data ? (
        <ProductCatalog
          english={english}
          products={rows}
          view={view}
          actions={actions}
          selectedQrIds={selectedQrIds}
          onToggleQr={toggleQrSelection}
          qrClasses={QR_CLASSES}
          selectionBar={selectedQrProducts.length ? <QrSelectionBar count={selectedQrProducts.length} english={english} onReview={() => setQrReviewOpen(true)} onClear={() => setSelectedQrIds([])} /> : null}
          onOpenDetails={(product) => setDetailsId(product.id)}
          publication={{ sources: storeSources, busyKey, onToggleStore: visibility.toggleStore, onMoveStore: (index, offset) => visibility.moveStore(storeSources, index, offset), onToggleProduct: visibility.toggleProduct }}
          emptyState={<EmptyState icon={Package} title={english ? 'No data' : 'لا توجد بيانات'} description={english ? 'No results match the current search or filters.' : 'لا توجد نتائج تطابق معايير البحث أو التصفية.'} />}
          ui={UI}
          resolveImage={resolveImageUrl}
        />
      ) : null}

      {details ? (
        <AdminProductDetails product={details} english={english} visibility={visibility} actions={actions(details).slice(1, 5)} onClose={() => setDetailsId(null)} />
      ) : null}

      {singleQrProduct ? <QrSingleDialog key={singleQrProduct.id} product={singleQrProduct} english={english} onClose={() => setSingleQrId(null)} /> : null}
      {qrReviewOpen && selectedQrProducts.length ? <QrBatchDialog products={selectedQrProducts} english={english} onClose={() => setQrReviewOpen(false)} /> : null}
      {addFor !== undefined ? <DirectAddStock key={addFor?.id ?? 'new'} product={addFor} onClose={() => setAddFor(undefined)} onAdded={reload} /> : null}
      {editing ? <EditCardDialog key={editing.id} product={editing} stores={data.stores} categories={data.categories} english={english} onClose={() => setEditId(null)} onSaved={reload} /> : null}
      <ConfirmModal
        isOpen={Boolean(deleting)}
        onClose={closeDelete}
        onConfirm={confirmDelete}
        title={english ? 'Delete card' : 'حذف البطاقة'}
        message={deleting ? (english ? `Delete ${deleting.name}? This cannot be undone.` : `حذف ${deleting.name}؟ لا يمكن التراجع.`) : ''}
        confirmLabel={english ? 'Delete' : 'حذف'}
        cancelLabel={english ? 'Cancel' : 'إلغاء'}
        loading={deleteBusy}
      />
    </div>
  );
}
