import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import SendIcon from '../../../shared/SendIcon.jsx';
import { AlertTriangle, Check, Plus, Trash2, X } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import { focusWasLost } from '../../../shared/focusWasLost.js';
import { UnsavedChangesContext } from '../../../shared/unsavedChanges.js';
import '../../../shared/approvedRestockTheme.css';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import DisabledBranchNotice from '../components/DisabledBranchNotice.jsx';
import { useBranchDisabled, useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from '../../../shared/inventoryTable.module.css';
import ProductDetailsHost from './ProductDetailsHost.jsx';
import { useCatalogRows, useOnlineVisibility } from './productCatalogData.js';
import InventoryTable, { ProductImage } from '../../../shared/InventoryTable.jsx';
import StaffCatalogPicker, { PickerFooter } from '../../../shared/StaffCatalogPicker.jsx';
import useProductPicker from '../../../shared/useProductPicker.js';
import { productCode } from '../../../shared/productCode.mjs';
import { inventoryFilters, inventoryList } from '../../../shared/productFilters.mjs';
import StockRequested from '../../../shared/StockRequested.jsx';
import { comingTransfers, openRestocks } from '../../../shared/openRestock.mjs';
import { stockLevel, stockMark, waitedFor } from '../../../shared/stockLevel.mjs';

const balanceFor = (product) => Number(product.own_stock ?? product.stock ?? 0);
const BALANCE_VARIANTS = { waited: 'danger', low: 'warning' };
const isInvalidQuantity = (value) => {
  const raw = String(value ?? '').trim();
  return raw !== '' && (!Number.isInteger(Number(raw)) || Number(raw) < 1);
};

function QuantityAlert({ id, children }) {
  return (
    <p id={id} className={styles.qtyError} role="alert">
      <AlertTriangle size={15} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export default function InventoryPage({ onProductAction, initialProductId = null, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { user, storeName } = useAuth();
  const onlineManager = user?.role === 'online-manager';
  const { request } = useStoreManager();
  const disabled = useBranchDisabled();
  const { showToast } = useToast();
  const productsResource = useStoreResource('products');
  const transfersResource = useStoreResource('transfers');
  const requestsResource = useStoreResource(onlineManager ? 'myOpenProductRequests' : 'openProductRequests');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialProductId ? [initialProductId] : []));
  const [quantities, setQuantities] = useState({});
  const [modalOpen, setModalOpen] = useState(() => Boolean(initialProductId));
  const { picking, trigger, openPicker, closePicker } = useProductPicker();
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  // The address names the opened product, so Back closes it and a notification's link opens it (#243, #404).
  const openId = navigationOptions.productId ?? null;
  // Filters and the opened product keep this page with its quantities, so their address changes do not ask.
  const guard = useContext(UnsavedChangesContext);
  const changeAddress = (change) => {
    guard?.release();
    onFilterChange?.(change);
  };
  const openProduct = (product) => changeAddress({ product: product.id, productId: undefined });
  const closeProduct = () => changeAddress({ product: undefined, productId: undefined });
  // What was opened from a product goes with it when Back closes the product.
  const [closedWith, setClosedWith] = useState(openId);
  if (openId !== closedWith) {
    setClosedWith(openId);
    if (!openId) setModalOpen(false);
  }
  const site = storeName || (onlineManager
    ? (english ? 'Online Store' : 'المتجر الإلكتروني')
    : (english ? 'Branch' : 'الفرع'));
  const label = english
    ? {
        restock: 'Restock', add: 'Add to Request', added: 'Selected',
        selectionBar: 'Restock selection bar', review: 'Review & Send Restock', clearSelection: 'Clear selection',
        dialog: 'Multi-Item Restock Request', current: 'Current stock', qty: 'Qty', qtyFor: 'Quantity for', placeholderQty: 'Optional (Manager decides)', remove: 'Remove',
        footerHint: 'Leave quantity blank to let Stores Manager decide (not treated as zero).', close: 'Close', submit: 'Send to Stores Manager',
        invalid: 'Enter a whole number ≥ 1 or leave blank',
        submitError: 'The restock request could not be submitted. Check your connection and try again.',
      }
    : {
        restock: 'طلب تعبئة', add: 'إضافة للطلب', added: 'مضاف للطلب',
        selectionBar: 'شريط طلب التعبئة', review: 'مراجعة وإرسال طلب التعبئة', clearSelection: 'إلغاء تحديد الكل',
        dialog: 'طلب تعبئة متعدد المنتجات', current: 'الرصيد الحالي', qty: 'الكمية', qtyFor: 'كمية', placeholderQty: 'اختياري (تقدير المدير)', remove: 'حذف',
        footerHint: 'اترك خانة الكمية فارغة لترك تقدير الكمية لمدير المتاجر (لا تُعامل كصفر).', close: 'إغلاق', submit: 'إرسال إلى مدير المتاجر',
        invalid: 'أدخل عدداً صحيحاً أكبر من 0 أو اترك الخانة فارغة',
        submitError: 'تعذّر إرسال طلب التعبئة. تحقق من الاتصال ثم أعد المحاولة.',
      };

  // A zero balance still belongs to the site. Keep the full catalog for refill requests.
  const inventory = useMemo(() => products
    .filter((product) => product.has_site_balance)
    .map((product) => ({ ...product, stock: balanceFor(product) })), [products]);
  // Selection order, as in the approved modal.
  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const selectedProducts = [...selectedIds].map((id) => productsById.get(id)).filter(Boolean);
  // Closing the window keeps the typed quantities for its next opening. Leaving the page loses them, so it asks.
  const typed = selectedProducts.some((product) => quantities[product.id]);
  const { rows: catalogRows, sources: storeSources } = useCatalogRows(productsResource.data, { onlineManager, storeName: site });
  const visibility = useOnlineVisibility({ english, refresh: productsResource.refresh, sources: storeSources, onError: (message) => showToast({ message, type: 'error' }) });
  const details = catalogRows.find((product) => product.id === openId) ?? null;
  // Asked here, before the products hub records an action for a tab that then does not open.
  async function runElsewhere(action, id) {
    if (typed && !await guard.confirmDiscard()) return;
    onProductAction?.(action, id);
  }
  // The approved details actions (#86); the ones the products tab owns run there.
  const detailActions = (product) => [
    { label: english ? 'Print QR Labels' : 'طباعة ملصقات QR', disabled: !product.qr_code, onClick: () => runElsewhere('print', product.id) },
    { disabled, label: english ? 'Add Stock' : 'إضافة كمية', onClick: () => runElsewhere('batch', product.id) },
    { disabled, label: english ? 'Refill Request' : 'طلب تعبئة', onClick: () => refill(product.id) },
    { disabled, label: onlineManager ? (english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره') : (english ? 'Request Edit' : 'طلب تعديل'), onClick: () => runElsewhere('edit', product.id) },
    {
      label: english ? 'Transfer Stock' : 'نقل بضاعة',
      disabled,
      disabledReason: balanceFor(product) === 0 ? (english ? 'No stock at this site' : 'لا رصيد في هذا الموقع') : null,
      onClick: () => runElsewhere('transfer', product.id),
    },
  ];

  function toggleProduct(id) {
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

  const restockForm = useRef(null);
  const sent = useRef(false);

  function updateQuantity(id, value) {
    setQuantities({ ...quantities, [id]: value });
    setActionError('');
  }

  // The product's refill action: the restock window with this product in it, in the product's place.
  function refill(id) {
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
    if (disabled) return;
    setActionError('');
    if (selectedProducts.some((product) => isInvalidQuantity(quantities[product.id]))) {
      focusFirstInvalid(restockForm);
      return;
    }
    const items = selectedProducts.map((product) => {
      const rawQuantity = String(quantities[product.id] ?? '').trim();
      return { product_id: product.id, quantity: rawQuantity === '' ? null : Number(rawQuantity) };
    });

    setSubmitting(true);
    try {
      const result = onlineManager
        ? await request('submitRestockRequest', { items })
        : await request('submitProductRequest', { type: 'restock', items });
      const number = <bdi dir="ltr" translate="no">{toLatinNum(result?.request?.number ?? '')}</bdi>;
      const count = countWords('item', items.length, preferences.language);
      showToast({
        type: 'success',
        message: english
          ? <>Restock request {number} ({count}) sent to Stores Manager. Track it in My Requests.</>
          : <>تم إرسال طلب التعبئة {number} ({count}) إلى مدير المتاجر. يمكنك متابعته في «طلباتي».</>,
      });
      setModalOpen(false);
      setSelectedIds(new Set());
      setQuantities({});
      sent.current = true;
      requestsResource.refresh();
    } catch (error) {
      if (error?.body?.code === 'branch_disabled') return;
      console.error('InventoryPage.submitRequest: restock request failed', { status: error?.status, message: error?.message });
      setActionError(error?.status === 422 ? label.invalid : label.submitError);
    } finally {
      setSubmitting(false);
    }
  }

  const filters = inventoryFilters(navigationOptions);
  const list = inventoryList(inventory, filters, preferences.language);
  const requested = useMemo(() => openRestocks(requestsResource.data?.requests), [requestsResource.data]);
  // The bar that opened the window is gone once the request is sent: the focus goes to the search over the list.
  useEffect(() => {
    if (!sent.current) return;
    sent.current = false;
    if (focusWasLost()) document.querySelector('main input[type="search"]')?.focus();
  }, [requested]);
  const here = transfersResource.data?.current_location?.id;
  const coming = useMemo(() => comingTransfers(transfersResource.data?.transfers), [transfersResource.data]);
  const comingTo = (product) => (coming.get(product.id) ?? []).filter((transfer) => transfer.toId === here);
  const waits = useMemo(() => waitedFor(transfersResource.data?.balances, requested), [transfersResource.data, requested]);
  const waited = (product) => waits(product.id, here);
  // The button leads where pieces run out and nobody has asked yet.
  const wanted = (product) => stockLevel(product.stock) !== 'ok' && !requested.has(product.id);

  return (
    <div className={styles.page} lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-approved-theme="" data-edited={typed}>
      {disabled && !modalOpen && <DisabledBranchNotice />}
      <InventoryTable
        list={list} openId={openId} waited={waited} requested={requested} comingTo={comingTo} site={storeDisplayName({ name: site, kind: onlineManager ? 'online' : 'branch' }, english)} english={english} loaded={Boolean(productsResource.data)}
        error={productsResource.error} onRetry={productsResource.refresh}
        components={{ DataTable, Badge, Button }} imageFor={resolveImageUrl}
        toLatinNum={toLatinNum} onDetails={openProduct}
        filters={filters} onFilterChange={changeAddress}
        actionColumns={[{
          key: 'action', label: label.restock, render: (_, product) => {
            const added = selectedIds.has(product.id);
            return <Button disabled={disabled} size="sm" variant={added ? 'primary' : wanted(product) ? 'outline' : 'ghost'} icon={added ? Check : Plus} onClick={() => toggleProduct(product.id)}>{added ? label.added : label.add}</Button>;
          },
        }]}
      >
        {selectedProducts.length > 0 ? (
          <div className={styles.selectionBar} role="region" aria-label={label.selectionBar}>
            <span className={styles.selectionSummary}>
              {english
                ? `${countWords('product', selectedProducts.length, 'en')} selected for restock`
                : `تم تحديد ${countWords('product', selectedProducts.length, 'ar', { afterPreposition: true })} لطلب التعبئة`}
            </span>
            <div className={styles.selectionActions}>
              <Button disabled={disabled} size="sm" icon={SendIcon} onClick={() => { setActionError(''); setModalOpen(true); }}>
                {`${label.review} (${toLatinNum(selectedProducts.length)})`}
              </Button>
              <button type="button" aria-label={label.clearSelection} onClick={clearSelection} className={styles.selectionClearBtn}><X size={16} aria-hidden="true" /></button>
            </div>
          </div>
        ) : null}
      </InventoryTable>

      {details && !modalOpen ? (
        <ProductDetailsHost
          product={details}
          list={list.listed}
          onSelect={openProduct}
          requested={requested.get(details.id)}
          english={english}
          onlineManager={onlineManager}
          visibility={visibility}
          actions={detailActions(details)}
          onClose={closeProduct}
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
          <div className={styles.modalFooter}>
            <span className={styles.modalFooterHint}>{label.footerHint}</span>
            <div className={styles.modalFooterActions}>
              <Button type="button" variant="ghost" onClick={closeModal} disabled={submitting}>{label.close}</Button>
              <Button type="submit" form="restock-form" disabled={disabled} icon={SendIcon} loading={submitting}>{label.submit}</Button>
            </div>
          </div>
        )}
      >
        {disabled && <DisabledBranchNotice />}
        {picking ? (
          <StaffCatalogPicker
            products={products} excludedIds={selectedIds} imageFor={resolveImageUrl} english={english}
            onPick={(product) => { refill(product.id); closePicker(); }}
          />
        ) : (
          <form ref={restockForm} id="restock-form" noValidate className={styles.modalForm} onSubmit={submitRequest}>
            {actionError ? <QuantityAlert>{actionError}</QuantityAlert> : null}
            {selectedProducts.map((product) => {
              const balance = balanceFor(product);
              // Read from the quantity, so the message is there after reopening too.
              const invalid = isInvalidQuantity(quantities[product.id]);
              const errorId = `restock-quantity-error-${product.id}`;
              return (
                <article className={styles.modalItemRow} key={product.id}>
                  <div className={styles.productCell}>
                    <ProductImage product={product} imageFor={resolveImageUrl} />
                    <div>
                      <strong><bdi>{product.name}</bdi></strong>
                      <div className={styles.modalProductMeta}>
                        <small><bdi dir="ltr">{productCode(product.id)}</bdi></small>
                        <Badge text={`${label.current}: ${toLatinNum(balance)}`} variant={BALANCE_VARIANTS[stockMark(balance, waited(product))]} />
                        <StockRequested requests={requested.get(product.id)} english={english} />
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
                        aria-describedby={invalid ? errorId : undefined}
                        className={styles.modalQtyInput}
                        onChange={(event) => updateQuantity(product.id, event.target.value)}
                      />
                    </label>
                    <Button type="button" size="sm" variant="ghost" icon={Trash2} aria-label={`${label.remove} ${product.name}`} disabled={submitting} onClick={() => toggleProduct(product.id)} />
                  </div>
                  {invalid ? <QuantityAlert id={errorId}>{label.invalid}</QuantityAlert> : null}
                </article>
              );
            })}
            <button ref={trigger} type="button" className={styles.addProduct} onClick={openPicker} disabled={submitting}>
              <Plus size={18} aria-hidden="true" />
              {english ? 'Add Product' : 'إضافة منتج'}
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
