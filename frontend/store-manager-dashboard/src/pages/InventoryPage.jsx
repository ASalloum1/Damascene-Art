import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ClipboardList, Package, Pencil, Plus, QrCode, Send, Trash2, Truck, X } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import '../../../shared/approvedRestockTheme.css';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Modal from '../components/ui/Modal.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from '../../../shared/inventoryTable.module.css';
import ProductDetailsHost from './ProductDetailsHost.jsx';
import { useCatalogRows, useOnlineVisibility } from './productCatalogData.js';
import InventoryTable, { ProductImage } from '../../../shared/InventoryTable.jsx';
import StaffCatalogPicker, { PickerFooter } from '../../../shared/StaffCatalogPicker.jsx';
import useProductPicker from '../../../shared/useProductPicker.js';
import usePickerVariant, { preview } from '../../../shared/usePickerVariant.js';
import PickerPreviewFooter from '../../../shared/PickerPreviewFooter.jsx';
import RefillAddVariant from './RefillAddVariants.jsx';
import { productCode } from '../../../shared/productCode.mjs';

const balanceFor = (product) => Number(product.own_stock ?? product.stock ?? 0);
const stockVariant = (balance) => (balance === 0 ? 'danger' : balance <= 3 ? 'warning' : 'success');
const isInvalidQuantity = (value) => {
  const raw = String(value ?? '').trim();
  return raw !== '' && (!Number.isInteger(Number(raw)) || Number(raw) < 1);
};

export default function InventoryPage({ onNavigate, onProductAction, initialProductId = null, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { user, storeName } = useAuth();
  const onlineManager = user?.role === 'online-manager';
  const { request } = useStoreManager();
  const productsResource = useStoreResource('products');
  const requestsResource = useStoreResource(onlineManager ? 'myProductRequests' : 'productRequests');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialProductId ? [initialProductId] : []));
  const [quantities, setQuantities] = useState({});
  const [modalOpen, setModalOpen] = useState(() => Boolean(initialProductId));
  const { picking, trigger, openPicker, closePicker } = useProductPicker();
  const addVariant = usePickerVariant('addVariant');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [sent, setSent] = useState(null);
  const [detailsId, setDetailsId] = useState(null);
  // A notification link (`?product=`) opens that product's details once per navigation (#243).
  const linkedProduct = navigationOptions.productId ? `${navigationOptions.productId}:${navigationOptions.navNonce}` : null;
  const [openedLink, setOpenedLink] = useState(null);
  if (linkedProduct !== openedLink) {
    setOpenedLink(linkedProduct);
    if (linkedProduct) setDetailsId(navigationOptions.productId);
  }
  // Closing drops the product from the address, so a reload does not reopen it.
  const closeDetails = () => {
    setDetailsId(null);
    if (navigationOptions.productId) onFilterChange?.({ product: undefined, productId: undefined });
  };
  const site = storeName || (onlineManager
    ? (english ? 'Online Store' : 'المتجر الإلكتروني')
    : (english ? 'Branch' : 'الفرع'));
  const label = english
    ? {
        restock: 'Restock', add: 'Add to Request', added: 'Selected',
        selectionBar: 'Restock selection bar', review: 'Review & Send Restock', clearSelection: 'Clear selection',
        dialog: 'Multi-Item Restock Request', current: 'Current stock', qty: 'Qty', qtyFor: 'Quantity for', placeholderQty: 'Optional (Manager decides)', remove: 'Remove',
        footerHint: 'Leave quantity blank to let Stores Manager decide (not treated as zero).', close: 'Close', submit: 'Send to Stores Manager',
        invalid: 'Enter a whole number ≥ 1 or leave blank', openMine: 'Open My Requests',
        submitError: 'The restock request could not be submitted. Check your connection and try again.',
      }
    : {
        restock: 'طلب تعبئة', add: 'إضافة للطلب', added: 'مضاف للطلب',
        selectionBar: 'شريط طلب التعبئة', review: 'مراجعة وإرسال طلب التعبئة', clearSelection: 'إلغاء تحديد الكل',
        dialog: 'طلب تعبئة متعدد الأصناف', current: 'الرصيد الحالي', qty: 'الكمية', qtyFor: 'كمية', placeholderQty: 'اختياري (تقدير المدير)', remove: 'حذف',
        footerHint: 'اترك خانة الكمية فارغة لترك تقدير الكمية لمدير المتاجر (لا تُعامل كصفر).', close: 'إغلاق', submit: 'إرسال إلى مدير المتاجر',
        invalid: 'أدخل عدداً صحيحاً أكبر من 0 أو اترك الخانة فارغة', openMine: 'فتح «طلباتي»',
        submitError: 'تعذّر إرسال طلب التعبئة. تحقق من الاتصال ثم أعد المحاولة.',
      };

  // A zero balance still belongs to the site. Keep the full catalog for refill requests.
  const inventory = useMemo(() => products
    .filter((product) => product.has_site_balance)
    .map((product) => ({ ...product, stock: balanceFor(product) })), [products]);
  // Selection order, as in the approved modal.
  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const selectedProducts = [...selectedIds].map((id) => productsById.get(id)).filter(Boolean);
  const { rows: catalogRows, sources: storeSources } = useCatalogRows(productsResource.data, { onlineManager, storeName: site });
  const visibility = useOnlineVisibility({ english, refresh: productsResource.refresh, sources: storeSources });
  const details = catalogRows.find((product) => product.id === detailsId) ?? null;
  // The approved details actions (#86); the ones the products tab owns run there.
  const detailActions = (product) => [
    { label: english ? 'Print QR Labels' : 'طباعة ملصقات QR', icon: QrCode, disabled: !product.qr_code, onClick: () => onProductAction?.('print', product.id) },
    { label: english ? 'Add Batch' : 'إضافة دفعة', icon: Plus, onClick: () => onProductAction?.('batch', product.id) },
    { label: english ? 'Refill Request' : 'طلب تعبئة', icon: Package, onClick: () => refill(product.id) },
    { label: onlineManager ? (english ? 'Edit Card' : 'تعديل البطاقة') : (english ? 'Request Edit' : 'طلب تعديل'), icon: Pencil, onClick: () => onProductAction?.('edit', product.id) },
    {
      label: english ? 'Transfer Stock' : 'نقل بضاعة',
      icon: Truck,
      disabledReason: balanceFor(product) === 0 ? (english ? 'No stock at this site' : 'لا رصيد في هذا الموقع') : null,
      onClick: () => onProductAction?.('transfer', product.id),
    },
  ];

  function toggleProduct(id) {
    setSent(null);
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
      const remaining = { ...quantities };
      delete remaining[id];
      setQuantities(remaining);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
    if (next.size === 0) {
      setModalOpen(false);
      setActionError('');
    }
  }

  // Derived, so the alert is there whenever an invalid quantity is, including after reopening.
  const hasInvalidQuantity = selectedProducts.some((product) => isInvalidQuantity(quantities[product.id]));
  const formError = hasInvalidQuantity ? label.invalid : actionError;

  function updateQuantity(id, value) {
    setQuantities({ ...quantities, [id]: value });
    setActionError('');
  }

  // The details window's refill action: the restock window with this product in it.
  function refill(id) {
    setDetailsId(null);
    setSent(null);
    setActionError('');
    setSelectedIds((current) => new Set(current).add(id));
    setModalOpen(true);
  }

  function clearSelection() {
    setSelectedIds(new Set());
    setQuantities({});
    setActionError('');
  }

  function closeModal() {
    if (submitting) return;
    closePicker();
    setModalOpen(false);
    setActionError('');
  }

  async function submitRequest(event) {
    event.preventDefault();
    setActionError('');
    if (hasInvalidQuantity) return;
    const items = selectedProducts.map((product) => {
      const rawQuantity = String(quantities[product.id] ?? '').trim();
      return { product_id: product.id, quantity: rawQuantity === '' ? null : Number(rawQuantity) };
    });

    setSubmitting(true);
    try {
      const result = onlineManager
        ? await request('submitRestockRequest', { items })
        : await request('submitProductRequest', { type: 'restock', items });
      setSent({ number: result?.request?.number ?? '', count: items.length });
      setModalOpen(false);
      setSelectedIds(new Set());
      setQuantities({});
      requestsResource.refresh();
    } catch (error) {
      console.error('InventoryPage.submitRequest: restock request failed', { status: error?.status, message: error?.message });
      setActionError(error?.status === 422 ? label.invalid : label.submitError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page} lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      <InventoryTable
        products={inventory} site={storeDisplayName({ name: site, kind: onlineManager ? 'online' : 'branch' }, english)} english={english} loaded={Boolean(productsResource.data)}
        error={productsResource.error} onRetry={productsResource.refresh}
        components={{ StatCard, DataTable, Badge, Button }} imageFor={resolveImageUrl}
        toLatinNum={toLatinNum} onDetails={setDetailsId}
        actionColumn={{
          key: 'action', label: label.restock, render: (_, product) => {
            const added = selectedIds.has(product.id);
            return <Button size="sm" variant={added ? 'primary' : 'outline'} icon={added ? Check : Plus} onClick={() => toggleProduct(product.id)}>{added ? label.added : label.add}</Button>;
          },
        }}
      >
        {sent ? (
          <div className={styles.notice} role="status">
            <span>
              {english
                ? `Restock request ${sent.number} (${countWords('item', sent.count, 'en')}) sent to Stores Manager. Track it in My Requests.`
                : `تم إرسال طلب التعبئة ${sent.number} (${countWords('item', sent.count)}) إلى مدير المتاجر. يمكنك متابعته في «طلباتي».`}
            </span>
            <Button size="sm" variant="outline" icon={ClipboardList} onClick={() => onNavigate?.('my-requests')}>{label.openMine}</Button>
          </div>
        ) : null}

        {selectedProducts.length > 0 ? (
          <div className={styles.selectionBar} role="region" aria-label={label.selectionBar}>
            <span className={styles.selectionSummary}>
              {english
                ? `${countWords('product', selectedProducts.length, 'en')} selected for restock`
                : `تم تحديد ${countWords('product', selectedProducts.length)} لطلب التعبئة`}
            </span>
            <div className={styles.selectionActions}>
              <Button size="sm" icon={Send} onClick={() => { setActionError(''); setModalOpen(true); }}>
                {`${label.review} (${toLatinNum(selectedProducts.length)})`}
              </Button>
              <button type="button" aria-label={label.clearSelection} onClick={clearSelection} className={styles.selectionClearBtn}><X size={16} aria-hidden="true" /></button>
            </div>
          </div>
        ) : null}
      </InventoryTable>

      {details ? (
        <ProductDetailsHost
          product={details}
          english={english}
          onlineManager={onlineManager}
          visibility={visibility}
          actions={detailActions(details)}
          onClose={closeDetails}
        />
      ) : null}

      <Modal
        isOpen={modalOpen && selectedProducts.length > 0}
        onClose={closeModal}
        title={picking ? (english ? 'Choose Product' : 'اختيار المنتج') : `${label.dialog} (${toLatinNum(selectedProducts.length)})`}
        size="lg"
        variant="approved-restock"
        dir={english ? 'ltr' : 'rtl'}
        closeLabel={label.close}
        closeOnBackdrop={!submitting}
        footer={picking ? (
          <PickerFooter Button={Button} english={english} onBack={closePicker} />
        ) : (
          <PickerPreviewFooter parameter="addVariant" variant={addVariant} english={english} busy={submitting}>
            <div className={styles.modalFooter}>
              <span className={styles.modalFooterHint}>{label.footerHint}</span>
              <div className={styles.modalFooterActions}>
                <Button type="button" variant="ghost" onClick={closeModal} disabled={submitting}>{label.close}</Button>
                <Button type="submit" form="restock-form" icon={Send} loading={submitting}>{label.submit}</Button>
              </div>
            </div>
          </PickerPreviewFooter>
        )}
      >
        {picking ? (
          <StaffCatalogPicker
            products={products} excludedIds={selectedIds} imageFor={resolveImageUrl} english={english}
            onPick={(product) => { refill(product.id); closePicker(); }}
          />
        ) : (
          <form id="restock-form" noValidate className={styles.modalForm} onSubmit={submitRequest}>
            {formError ? (
              <p id="restock-quantity-error" className={styles.qtyError} role="alert">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>{formError}</span>
              </p>
            ) : null}
            {selectedProducts.map((product) => {
              const balance = balanceFor(product);
              const invalid = isInvalidQuantity(quantities[product.id]);
              return (
                <article className={styles.modalItemRow} key={product.id}>
                  <div className={styles.productCell}>
                    <ProductImage product={product} imageFor={resolveImageUrl} />
                    <div>
                      <strong><bdi>{product.name}</bdi></strong>
                      <div className={styles.modalProductMeta}>
                        <small dir="ltr">{productCode(product.id)}</small>
                        <Badge text={`${label.current}: ${toLatinNum(balance)}`} variant={stockVariant(balance)} />
                      </div>
                    </div>
                  </div>
                  <div className={styles.modalItemControls}>
                    <label className={styles.modalQtyLabel}>
                      {label.qty}
                      <input
                        aria-label={`${label.qtyFor} ${product.name}`}
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        placeholder={label.placeholderQty}
                        value={quantities[product.id] ?? ''}
                        aria-invalid={invalid}
                        aria-describedby={invalid ? 'restock-quantity-error' : undefined}
                        className={styles.modalQtyInput}
                        onChange={(event) => updateQuantity(product.id, event.target.value)}
                      />
                    </label>
                    <Button type="button" size="sm" variant="ghost" icon={Trash2} aria-label={`${label.remove} ${product.name}`} disabled={submitting} onClick={() => toggleProduct(product.id)} />
                  </div>
                </article>
              );
            })}
            {!preview || addVariant === 'a' ? (
              <Button
                ref={trigger} type="button" className={styles.addProduct} variant="outline" icon={Plus}
                onClick={openPicker} disabled={submitting}
              >
                {english ? 'Add Product' : 'إضافة منتج'}
              </Button>
            ) : (
              <RefillAddVariant
                variant={addVariant} english={english} ref={trigger} onClick={openPicker} disabled={submitting}
              />
            )}
          </form>
        )}
      </Modal>
    </div>
  );
}
