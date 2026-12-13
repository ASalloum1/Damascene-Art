import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ClipboardList, Package, Pencil, Plus, QrCode, Search, Send, Trash2, Truck, X, XCircle } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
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
import { productCode } from '../../../shared/productCode.mjs';

function ProductImage({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return src && !failed
    ? <img className={styles.image} src={src} alt={product.name} onError={() => setFailed(true)} />
    : <span className={styles.imagePlaceholder} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

const balanceFor = (product) => Number(product.stock ?? product.own_stock ?? 0);
const stockVariant = (balance) => (balance === 0 ? 'danger' : balance <= 3 ? 'warning' : 'success');
const isInvalidQuantity = (value) => {
  const raw = String(value ?? '').trim();
  return raw !== '' && (!Number.isInteger(Number(raw)) || Number(raw) < 1);
};

export default function InventoryPage({ onNavigate, onProductAction, initialProductId = null, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const lang = english ? 'en' : 'ar';
  const { user, storeName } = useAuth();
  const onlineManager = user?.role === 'online-manager';
  const { request } = useStoreManager();
  const productsResource = useStoreResource('products');
  const requestsResource = useStoreResource(onlineManager ? 'myProductRequests' : 'productRequests');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [search, setSearch] = useState('');
  const [inventoryFilter, setInventoryFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialProductId ? [initialProductId] : []));
  const [quantities, setQuantities] = useState({});
  const [modalOpen, setModalOpen] = useState(() => Boolean(initialProductId));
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
        indicators: 'Inventory indicators', siteProducts: 'Site Products', lowStock: 'Low Stock', outOfStock: 'Out of Stock',
        out: 'Out of stock', low: 'Low stock', inStock: 'In stock',
        stockLevels: 'Product stock levels', heading: `${site} Stock`, hint: 'Alert at 3 units or less. Select products then click Review & Send Restock.',
        search: 'Search stock items', placeholder: 'Search by name or code...', clearSearch: 'Clear search', showAll: 'Show all products',
        noMatch: 'No products match your search', noEmpty: 'No out-of-stock products', noLow: 'No low-stock products', noProducts: 'No products available',
        product: 'Product', balance: 'Physical Stock', status: 'Status', restock: 'Restock', add: 'Add to Request', added: 'Selected',
        selectionBar: 'Restock selection bar', review: 'Review & Send Restock', clearSelection: 'Clear selection',
        dialog: 'Multi-Item Restock Request', current: 'Current stock', qty: 'Qty', qtyFor: 'Quantity for', placeholderQty: 'Optional (Manager decides)', remove: 'Remove',
        footerHint: 'Leave quantity blank to let Stores Manager decide (not treated as zero).', close: 'Close', submit: 'Send to Stores Manager',
        invalid: 'Enter a whole number ≥ 1 or leave blank', openMine: 'Open My Requests',
        loading: 'Loading inventory...', error: 'Inventory could not be loaded. Refresh and try again.',
        submitError: 'The restock request could not be submitted. Check your connection and try again.',
      }
    : {
        indicators: 'مؤشرات المخزون', siteProducts: 'أصناف الموقع', lowStock: 'مخزون منخفض', outOfStock: 'نافد المخزون',
        out: 'نافد', low: 'منخفض', inStock: 'متوفر',
        stockLevels: 'أرصدة الأصناف', heading: `أرصدة ${site}`, hint: 'تنبيه عند 3 قطع أو أقل. حدّد الأصناف المطلوبة ثم اضغط «مراجعة وإرسال طلب التعبئة».',
        search: 'بحث في أرصدة الأصناف', placeholder: 'بحث بالاسم أو الكود...', clearSearch: 'مسح البحث', showAll: 'عرض كل الأصناف',
        noMatch: 'لا توجد أصناف مطابقة للبحث', noEmpty: 'لا توجد أصناف نافدة المخزون', noLow: 'لا توجد أصناف منخفضة المخزون', noProducts: 'لا توجد أصناف متوفرة',
        product: 'الصنف', balance: 'الرصيد الفعلي', status: 'الحالة', restock: 'طلب تعبئة', add: 'إضافة للطلب', added: 'مضاف للطلب',
        selectionBar: 'شريط طلب التعبئة', review: 'مراجعة وإرسال طلب التعبئة', clearSelection: 'إلغاء تحديد الكل',
        dialog: 'طلب تعبئة متعدد الأصناف', current: 'الرصيد الحالي', qty: 'الكمية', qtyFor: 'كمية', placeholderQty: 'اختياري (تقدير المدير)', remove: 'حذف',
        footerHint: 'اترك خانة الكمية فارغة لترك تقدير الكمية لمدير المتاجر (لا تُعامل كصفر).', close: 'إغلاق', submit: 'إرسال إلى مدير المتاجر',
        invalid: 'أدخل عدداً صحيحاً أكبر من 0 أو اترك الخانة فارغة', openMine: 'فتح «طلباتي»',
        loading: 'جارٍ تحميل المخزون...', error: 'تعذّر تحميل المخزون. حدّث الصفحة ثم حاول مجدداً.',
        submitError: 'تعذّر إرسال طلب التعبئة. تحقق من الاتصال ثم أعد المحاولة.',
      };

  const inventoryCounts = useMemo(() => products.reduce((counts, product) => {
    const balance = balanceFor(product);
    if (balance === 0) counts.outOfStock += 1;
    else if (balance <= 3) counts.lowStock += 1;
    return counts;
  }, { lowStock: 0, outOfStock: 0 }), [products]);
  const query = search.trim().toLocaleLowerCase(lang);
  const visibleProducts = useMemo(() => products
    .map((product) => ({ ...product, stock: balanceFor(product) }))
    .filter((product) => (inventoryFilter === 'low'
      ? product.stock > 0 && product.stock <= 3
      : inventoryFilter === 'empty' ? product.stock === 0 : true))
    .filter((product) => !query || `${product.name} ${product.id} QR-${productCode(product.id)} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''}`
      .toLocaleLowerCase(lang).includes(query)), [inventoryFilter, lang, products, query]);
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
    { label: english ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => onProductAction?.('transfer', product.id) },
  ];

  const stockBadge = (balance) => (
    <Badge text={balance === 0 ? label.out : balance <= 3 ? label.low : label.inStock} variant={stockVariant(balance)} />
  );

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

  const loaded = !productsResource.isLoading && !productsResource.error;

  return (
    <div className={styles.page} lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      <div className={styles.metrics} role="group" aria-label={label.indicators}>
        {[
          ['all', label.siteProducts, products.length, Package, 'blue'],
          ['low', label.lowStock, inventoryCounts.lowStock, AlertTriangle, 'orange'],
          ['empty', label.outOfStock, inventoryCounts.outOfStock, XCircle, 'red'],
        ].map(([key, title, value, icon, color]) => (
          <button
            key={key}
            type="button"
            className={styles.metricButton}
            aria-label={`${title} ${toLatinNum(value)}`}
            aria-pressed={inventoryFilter === key}
            onClick={() => setInventoryFilter(key)}
          >
            <StatCard icon={icon} label={title} value={toLatinNum(value)} color={color} />
          </button>
        ))}
      </div>

      {productsResource.error ? <p className={styles.error} role="alert">{label.error}</p> : null}
      {productsResource.isLoading ? <p className={styles.loading} role="status">{label.loading}</p> : null}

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

      <section className={styles.panel} aria-label={label.stockLevels}>
        <div className={styles.tableHeading}>
          <div>
            <h2>{label.heading}</h2>
            <p>{label.hint}</p>
          </div>
          <div className={styles.searchField}>
            <Search size={15} aria-hidden="true" className={styles.searchIcon} />
            <input
              type="text"
              className={`${styles.searchInput} ${search ? styles.searchInputHasValue : ''}`}
              aria-label={label.search}
              placeholder={label.placeholder}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search ? <button type="button" aria-label={label.clearSearch} onClick={() => setSearch('')} className={styles.searchClearBtn}><X size={14} aria-hidden="true" /></button> : null}
          </div>
        </div>

        {loaded ? (
          <div className={styles.stockTable}>
            <DataTable
              rows={visibleProducts}
              emptyState={(
                <div className={styles.empty}>
                  {query ? <Search size={28} aria-hidden="true" /> : <Package size={28} aria-hidden="true" />}
                  <strong>{query ? label.noMatch : inventoryFilter === 'empty' ? label.noEmpty : inventoryFilter === 'low' ? label.noLow : label.noProducts}</strong>
                  {query
                    ? <Button size="sm" variant="outline" onClick={() => setSearch('')}>{label.clearSearch}</Button>
                    : inventoryFilter !== 'all'
                      ? <Button size="sm" variant="outline" onClick={() => setInventoryFilter('all')}>{label.showAll}</Button>
                      : null}
                </div>
              )}
              headers={[
                { key: 'name', label: label.product, render: (_, product) => (
                  <div className={styles.productCell}>
                    <ProductImage product={product} />
                    <div>
                      <button type="button" className={styles.productName} onClick={() => setDetailsId(product.id)}><strong>{product.name}</strong><small dir="ltr">{productCode(product.id)}</small></button>
                      <span className={styles.mobileStatus}>{stockBadge(product.stock)}</span>
                    </div>
                  </div>
                ) },
                { key: 'stock', label: label.balance, render: (stock) => <strong className={styles.balance}>{toLatinNum(stock)}</strong> },
                { key: 'status', label: label.status, render: (_, product) => stockBadge(product.stock) },
                { key: 'action', label: label.restock, render: (_, product) => {
                  const added = selectedIds.has(product.id);
                  return <Button size="sm" variant={added ? 'primary' : 'outline'} icon={added ? Check : Plus} onClick={() => toggleProduct(product.id)}>{added ? label.added : label.add}</Button>;
                } },
              ]}
            />
          </div>
        ) : null}
      </section>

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
        title={`${label.dialog} (${toLatinNum(selectedProducts.length)})`}
        size="lg"
        variant="approved-restock"
        dir={english ? 'ltr' : 'rtl'}
        closeLabel={label.close}
        closeOnBackdrop={!submitting}
        footer={(
          <div className={styles.modalFooter}>
            <span className={styles.modalFooterHint}>{label.footerHint}</span>
            <div className={styles.modalFooterActions}>
              <Button type="button" variant="ghost" onClick={closeModal} disabled={submitting}>{label.close}</Button>
              <Button type="submit" form="restock-form" icon={Send} loading={submitting}>{label.submit}</Button>
            </div>
          </div>
        )}
      >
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
                  <ProductImage product={product} />
                  <div>
                    <strong>{product.name}</strong>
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
        </form>
      </Modal>
    </div>
  );
}
