// Stores manager's Products tab, ported from the approved #86 prototype (ProductsManagementIntegrationPrototype,
// commit 24c50983, "stores" role): filters, the table or grid with every location's stock, online visibility
// (#59 comment 7133954258), the row menu, the details window and the store visibility section. Deleting and
// disabling a card, which the prototype menu does not show, stay in the row menu so no working action is lost.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Eye, Package, Pencil, Plus, QrCode, Trash2, Truck } from 'lucide-react';
import { catalogFilters, catalogList } from '../../../../shared/productFilters.mjs';
import ProductCatalog from '../../../../shared/ProductCatalog.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { CatalogControls, CatalogLoadError } from '../../../../shared/CatalogControls.jsx';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import FilterBar from '../../components/ui/FilterBar.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  deleteProduct,
  fetchAdminCategories,
  fetchOnlineCatalog,
  fetchProducts,
  fetchStockTransfers,
  updateProductStatus,
} from '../../api/adminApi.js';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { QrBatchDialog, QrSelectionBar, QrSingleDialog } from '../../../../shared/ProductQrLabels.jsx';
import { useLabelQueue } from '../../../../shared/useLabelQueue.js';
import { labelUi } from './AdminQrLabels.jsx';
import '../../../../shared/approvedRestockTheme.css';
import AdminProductDetails from './AdminProductDetails.jsx';
import { adminCatalogRows, sourceName, useAdminOnlineVisibility } from './adminOnlineVisibility.js';
import DirectAddStock from './DirectAddStock.jsx';
import EditCardDialog from './EditCardDialog.jsx';
import useOpenRestocks from './useOpenRestocks.js';
import styles from './ProductRequestsManagement.module.css';

// The delete refusals are two sentences each; the default 4 s toast is too short to read them.
const DELETE_REFUSAL_TOAST_MS = 8000;
const UI = { ActionMenu, DataTable, FilterBar };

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

export default function AdminCatalog({ onTransfer, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [view, setView] = useState('table');
  const [addFor, setAddFor] = useState(undefined);
  const [editId, setEditId] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [qrReviewOpen, setQrReviewOpen] = useState(false);
  const [singleQrId, setSingleQrId] = useState(null);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchProducts(options), fetchStockTransfers(options), fetchOnlineCatalog(options), fetchAdminCategories(options)])
      .then(([catalog, stock, online, categories]) => {
        setData({ products: catalog?.products ?? [], stock: stock ?? {}, online: online ?? {}, categories: categories?.categories ?? [] });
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
  const filters = catalogFilters(navigationOptions, rows, { publishes: true });
  const listed = catalogList(rows, filters);
  const requested = useOpenRestocks(reloadKey);
  const storeSources = useMemo(() => (data?.online.sources ?? []).map((source) => ({ ...source, name: sourceName(source, false), nameEn: sourceName(source, true) })), [data]);

  const visibility = useAdminOnlineVisibility({ english, reload });
  const { run, busyKey } = visibility;

  const actions = (product) => [
    { label: english ? 'View Product' : 'عرض المنتج', icon: Eye, onClick: () => openProduct(product) },
    { label: english ? 'Print QR Labels' : 'طباعة ملصقات QR', icon: QrCode, disabled: !product.qr_code, onClick: () => setSingleQrId(product.id) },
    { label: english ? 'Add Stock' : 'إضافة كمية', icon: Plus, onClick: () => setAddFor(product) },
    { label: english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره', icon: Pencil, onClick: () => setEditId(product.id) },
    { label: english ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => onTransfer(product.id) },
    {
      label: product.status === 'hidden' ? (english ? 'Enable Card' : 'تفعيل البطاقة') : (english ? 'Disable Card' : 'تعطيل البطاقة'),
      icon: Ban,
      onClick: () => run(`status-${product.id}`, () => updateProductStatus(product.id, product.status === 'hidden' ? 'active' : 'hidden'), english ? 'The card status could not be changed.' : 'تعذّر تغيير حالة البطاقة.'),
    },
    { label: english ? 'Delete' : 'حذف', icon: Trash2, danger: true, onClick: () => setDeleteId(product.id) },
  ];

  const queue = useLabelQueue(rows);
  // The address names the opened product, so Back closes it and a link opens it (#404).
  const openId = navigationOptions.productId ?? null;
  const openProduct = (product) => onFilterChange({ product: product.id, productId: undefined });
  const closeProduct = () => onFilterChange({ product: undefined, productId: undefined });
  const details = rows.find((product) => product.id === openId) ?? null;
  const editing = rows.find((product) => product.id === editId) ?? null;
  const deleting = rows.find((product) => product.id === deleteId) ?? null;
  const singleQrProduct = rows.find((product) => product.id === singleQrId && product.qr_code) ?? null;

  // What was opened from a product goes with it when Back closes the product.
  const [closedWith, setClosedWith] = useState(openId);
  if (openId !== closedWith) {
    setClosedWith(openId);
    if (!openId) {
      setAddFor(undefined);
      setEditId(null);
    }
  }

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
    showToast({ message: english ? <><bdi>{product.name}</bdi> was deleted.</> : <>حُذف <bdi>{product.name}</bdi></>, type: 'success' });
    reload();
  }

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      <HubActions>
        <CatalogControls Button={Button} english={english} view={view} setView={setView} onAdd={() => setAddFor(null)} />
      </HubActions>

      {loadError && <CatalogLoadError error={loadError} english={english} retry={reload} />}
      {!data && !loadError ? <div className={styles.loading} role="status">{english ? 'Loading products…' : 'جارٍ تحميل المنتجات…'}</div> : null}
      {data ? (
        <ProductCatalog
          english={english}
          products={rows}
          listed={listed}
          openId={openId}
          requested={requested}
          view={view}
          actions={actions}
          filters={filters}
          onFilterChange={onFilterChange}
          selectedQrIds={queue.ids}
          onToggleQr={queue.toggle}
          selectionBar={queue.items.length ? <QrSelectionBar Button={Button} count={queue.items.length} english={english} onReview={() => setQrReviewOpen(true)} onClear={queue.clear} /> : null}
          onOpenDetails={openProduct}
          publication={{ sources: storeSources, busyKey, onToggleStore: visibility.toggleStore, onMoveStore: (index, offset) => visibility.moveStore(storeSources, index, offset), onToggleProduct: visibility.toggleProduct }}
          emptyState={<EmptyState icon={Package} title={english ? 'No data' : 'لا توجد بيانات'} description={english ? 'No results match the current search or filters.' : 'لا توجد نتائج تطابق معايير البحث أو التصفية.'} />}
          ui={UI}
          resolveImage={resolveImageUrl}
        />
      ) : null}

      {/* A form opened from the product stands in its place, and closing the form comes back to it. */}
      {details && addFor === undefined && !editing ? (
        <AdminProductDetails product={details} list={listed} onSelect={openProduct} requested={requested?.get(details.id)} location={filters.location}
          english={english} visibility={visibility} actions={actions(details).slice(2, 5)} onClose={closeProduct} />
      ) : null}

      {singleQrProduct ? <QrSingleDialog location={filters.location} ui={labelUi} key={singleQrProduct.id} product={singleQrProduct} english={english} onClose={() => setSingleQrId(null)} /> : null}
      {qrReviewOpen ? <QrBatchDialog ui={labelUi} queue={queue} english={english} onClose={() => setQrReviewOpen(false)} /> : null}
      {addFor !== undefined ? <DirectAddStock key={addFor?.id ?? 'new'} product={addFor} onClose={() => setAddFor(undefined)} onAdded={reload} /> : null}
      {editing ? <EditCardDialog key={editing.id} product={editing} categories={data.categories} english={english} theme={preferences.theme} onClose={() => setEditId(null)} onSaved={reload} /> : null}
      <ConfirmModal
        isOpen={Boolean(deleting)}
        onClose={closeDelete}
        onConfirm={confirmDelete}
        title={english ? 'Delete card' : 'حذف البطاقة'}
        icon={Trash2}
        message={deleting ? (english ? <>Delete <bdi>{deleting.name}</bdi>? This cannot be undone.</> : <>حذف <bdi>{deleting.name}</bdi>؟ لا يمكن التراجع.</>) : ''}
        confirmLabel={english ? 'Delete' : 'حذف'}
        cancelLabel={english ? 'Cancel' : 'إلغاء'}
        loading={deleteBusy}
      />
    </div>
  );
}
