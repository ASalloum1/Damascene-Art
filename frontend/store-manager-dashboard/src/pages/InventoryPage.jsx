import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Package, Plus, Search, Send, Trash2, X, XCircle } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './InventoryPage.module.css';

function ProductImage({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return src && !failed
    ? <img className={styles.image} src={src} alt={product.name} onError={() => setFailed(true)} />
    : <span className={styles.imagePlaceholder} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

export default function InventoryPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const onlineManager = useAuth().user?.role === 'online-manager';
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const productsResource = useStoreResource('products');
  const requestsResource = useStoreResource(onlineManager ? 'myProductRequests' : 'productRequests');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [search, setSearch] = useState('');
  const [inventoryFilter, setInventoryFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [quantities, setQuantities] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const label = english
    ? {
        title: 'Inventory', description: 'Search current balances and request stock for several products at once.', search: 'Search inventory',
        placeholder: 'Search by name, details, or product ID', product: 'Product', balance: 'Current balance', select: 'Request restock for',
        selected: 'selected for restock', review: 'Review & Send Restock', empty: 'No matching products', emptyDescription: 'Try another name or product ID.',
        indicators: 'Inventory indicators', siteProducts: 'Site products', lowStock: 'Low stock', outOfStock: 'Out of stock', inStock: 'In stock', clearSelection: 'Clear selection',
        stockLevels: 'Product stock levels', addToRequest: 'Add to Request', addedToRequest: 'Selected',
        loading: 'Loading inventory...', error: 'Inventory could not be loaded. Refresh and try again.', noProducts: 'No products are available.',
        dialog: 'Multi-item restock request', current: 'Current balance', quantity: 'Quantity requested for', optional: 'Optional. Leave blank for the manager to estimate.',
        currentStock: 'Current stock', quantityShort: 'Qty',
        managerEstimate: 'Leave quantity blank for the manager to estimate. A blank value is not zero.', cancel: 'Cancel', submit: 'Submit restock request',
        invalid: 'Quantity must be a whole number greater than zero, or left blank.', submitted: 'Restock request submitted. Track it in My Requests.',
        submitError: 'The restock request could not be submitted. Check your connection and try again.', openRequests: 'My Requests',
      }
    : {
        title: 'إدارة المخزون', description: 'ابحث عن الرصيد الحالي واطلب تعبئة عدة أصناف معاً.', search: 'البحث في المخزون',
        placeholder: 'ابحث بالاسم أو المواصفات أو رقم الصنف', product: 'صنف', balance: 'الرصيد الحالي', select: 'طلب تعبئة',
        selected: 'أصناف محددة للتعبئة', review: 'مراجعة وإرسال طلب التعبئة', empty: 'لا توجد أصناف مطابقة', emptyDescription: 'جرّب اسماً أو رقم صنف آخر.',
        indicators: 'مؤشرات المخزون', siteProducts: 'أصناف الموقع', lowStock: 'مخزون منخفض', outOfStock: 'نافد المخزون', inStock: 'متوفر', clearSelection: 'إلغاء تحديد الكل',
        stockLevels: 'أرصدة الأصناف', addToRequest: 'إضافة للطلب', addedToRequest: 'مضاف للطلب',
        loading: 'جارٍ تحميل المخزون...', error: 'تعذّر تحميل المخزون. حدّث الصفحة ثم حاول مجدداً.', noProducts: 'لا توجد أصناف متاحة.',
        dialog: 'طلب تعبئة متعدد الأصناف', current: 'الرصيد الحالي', quantity: 'الكمية المطلوبة لـ', optional: 'اختيارية. اتركها فارغة ليقدّر المدير الكمية.',
        currentStock: 'الرصيد الحالي', quantityShort: 'الكمية',
        managerEstimate: 'اترك الكمية فارغة ليقدّرها المدير. الخانة الفارغة لا تعني صفراً.', cancel: 'إلغاء', submit: 'إرسال طلب التعبئة',
        invalid: 'يجب أن تكون الكمية عدداً صحيحاً أكبر من صفر، أو اتركها فارغة.', submitted: 'أُرسل طلب التعبئة. يمكنك متابعته في طلباتي.',
        submitError: 'تعذّر إرسال طلب التعبئة. تحقق من الاتصال ثم أعد المحاولة.', openRequests: 'طلباتي',
      };

  const balanceFor = (product) => Number(product.stock ?? product.own_stock ?? 0);
  const inventoryCounts = useMemo(() => products.reduce((counts, product) => {
    const balance = balanceFor(product);
    if (balance === 0) counts.outOfStock += 1;
    else if (balance <= 3) counts.lowStock += 1;
    return counts;
  }, { lowStock: 0, outOfStock: 0 }), [products]);
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
    const filteredByStock = products.filter((product) => {
      const balance = balanceFor(product);
      return inventoryFilter === 'low'
        ? balance > 0 && balance <= 3
        : inventoryFilter === 'empty'
          ? balance === 0
          : true;
    });
    if (!query) return filteredByStock;
    return filteredByStock.filter((product) => `${product.name} ${product.id} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''}`
      .toLocaleLowerCase(english ? 'en' : 'ar').includes(query));
  }, [english, inventoryFilter, products, search]);
  const selectedProducts = products.filter((product) => selectedIds.has(product.id));

  function toggleProduct(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (selectedIds.has(id)) {
      setQuantities((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }

  function closeModal() {
    if (submitting) return;
    setModalOpen(false);
    setActionError('');
  }

  async function submitRequest(event) {
    event.preventDefault();
    setActionError('');
    const items = selectedProducts.map((product) => {
      const rawQuantity = String(quantities[product.id] ?? '').trim();
      return { product_id: product.id, quantity: rawQuantity === '' ? null : Number(rawQuantity) };
    });
    if (items.some((item) => item.quantity !== null && (!Number.isInteger(item.quantity) || item.quantity < 1))) {
      setActionError(label.invalid);
      return;
    }

    setSubmitting(true);
    try {
      if (onlineManager) await request('submitRestockRequest', { items });
      else await request('submitProductRequest', { type: 'restock', items });
      showToast({ message: label.submitted, type: 'success' });
      setModalOpen(false);
      setSelectedIds(new Set());
      setQuantities({});
      requestsResource.refresh();
      onNavigate?.('my-requests');
    } catch (error) {
      console.error('InventoryPage.submitRequest: restock request failed', { status: error?.status, message: error?.message });
      setActionError(error?.status === 422 ? label.invalid : label.submitError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page} lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <Package size={25} aria-hidden="true" />
          <div><h1>{label.title}</h1><p>{label.description}</p></div>
        </div>
        {onlineManager ? <Button variant="outline" onClick={() => onNavigate?.('my-requests')}>{label.openRequests}</Button> : null}
      </header>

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
            aria-pressed={inventoryFilter === key}
            onClick={() => setInventoryFilter(key)}
          >
            <StatCard icon={icon} label={title} value={toLatinNum(value)} color={color} />
          </button>
        ))}
      </div>

      {productsResource.error ? <p className={styles.error} role="alert">{label.error}</p> : null}
      {productsResource.isLoading ? <p className={styles.loading} role="status">{label.loading}</p> : null}

      {selectedProducts.length > 0 ? (
        <div className={styles.selectionBar} role="region" aria-label={english ? 'Restock selection bar' : 'شريط طلب التعبئة'}>
          <span className={styles.selectionSummary}>{english ? `${toLatinNum(selectedProducts.length)} products ${label.selected}` : `تم تحديد ${toLatinNum(selectedProducts.length)} ${label.selected}`}</span>
          <div className={styles.selectionActions}>
            <Button size="sm" icon={Send} onClick={() => { setActionError(''); setModalOpen(true); }}>
              {`${label.review} (${toLatinNum(selectedProducts.length)})`}
            </Button>
            <button type="button" aria-label={label.clearSelection} onClick={() => {
              setSelectedIds(new Set());
              setQuantities({});
              setActionError('');
            }} className={styles.selectionClearBtn}><X size={16} aria-hidden="true" /></button>
          </div>
        </div>
      ) : null}

      <section className={styles.panel} aria-label={label.stockLevels}>
        <div className={styles.tableHeading}>
          <div>
            <h2>{label.stockLevels}</h2>
            <p>{english ? 'Select products for a restock request.' : 'حدّد الأصناف لإضافتها إلى طلب التعبئة.'}</p>
          </div>
          <div className={styles.tableTools}>
            <label className={styles.searchField}>
              <Search size={15} aria-hidden="true" className={styles.searchIcon} />
              <span className={styles.visuallyHidden}>{label.search}</span>
              <input className={styles.searchInput} aria-label={label.search} placeholder={label.placeholder} value={search} onChange={(event) => setSearch(event.target.value)} />
              {search ? <button type="button" aria-label={english ? 'Clear search' : 'مسح البحث'} onClick={() => setSearch('')} className={styles.searchClearBtn}><X size={15} /></button> : null}
            </label>
            <span className={styles.count}><bdi dir="ltr">{toLatinNum(filteredProducts.length)}</bdi> {label.product}</span>
          </div>
        </div>

        {!productsResource.isLoading && !productsResource.error && filteredProducts.length === 0 ? (
          <div className={styles.emptyState}><EmptyState icon={Package} title={products.length ? label.empty : label.noProducts} description={products.length ? label.emptyDescription : ''} /></div>
        ) : null}
        {!productsResource.isLoading && !productsResource.error && filteredProducts.length > 0 ? (
          <div className={`${styles.table} ${styles.stockTable}`}>
            <DataTable
              rows={filteredProducts.map((product) => ({ ...product, stock: balanceFor(product) }))}
              headers={[
                { key: 'product', label: label.product, render: (_, product) => <div className={styles.productCell}><ProductImage product={product} /><span><strong>{product.name}</strong><small dir="ltr">{product.id}</small><span className={styles.mobileStatus}><Badge text={product.stock === 0 ? label.outOfStock : product.stock <= 3 ? label.lowStock : label.inStock} variant={product.stock === 0 ? 'danger' : product.stock <= 3 ? 'warning' : 'success'} size="sm" /></span></span></div> },
                { key: 'stock', label: label.balance, render: (stock) => <strong className={styles.balance}>{toLatinNum(stock)}</strong> },
                { key: 'status', label: english ? 'Status' : 'الحالة', render: (_, product) => <Badge text={product.stock === 0 ? label.outOfStock : product.stock <= 3 ? label.lowStock : label.inStock} variant={product.stock === 0 ? 'danger' : product.stock <= 3 ? 'warning' : 'success'} size="sm" /> },
                { key: 'action', label: english ? 'Restock' : 'طلب تعبئة', render: (_, product) => {
                  const added = selectedIds.has(product.id);
                  return <Button size="sm" variant={added ? 'primary' : 'outline'} icon={added ? Check : Plus} onClick={() => toggleProduct(product.id)}>{added ? label.addedToRequest : label.addToRequest}</Button>;
                } },
              ]}
              emptyState={<EmptyState icon={Package} title={label.empty} description={label.emptyDescription} />}
            />
          </div>
        ) : null}
      </section>

      <Modal isOpen={modalOpen} onClose={closeModal} title={`${label.dialog} (${toLatinNum(selectedProducts.length)})`} size="lg" closeOnBackdrop={!submitting} footer={(
        <div className={styles.modalFooter}>
          <p>{label.managerEstimate}</p>
          <div><Button variant="ghost" onClick={closeModal} disabled={submitting}>{label.cancel}</Button><Button type="submit" form="restock-form" icon={Check} loading={submitting}>{label.submit}</Button></div>
        </div>
      )}>
        <form id="restock-form" className={styles.modalForm} onSubmit={submitRequest}>
          {actionError ? <p id="restock-quantity-error" className={styles.error} role="alert">{actionError}</p> : null}
          <p className={styles.modalHint}>{label.optional}</p>
          {selectedProducts.map((product) => (
            <article className={styles.modalItemRow} key={product.id}>
              <div className={styles.modalProductCell}>
                <ProductImage product={product} />
                <div>
                  <strong>{product.name}</strong>
                  <div className={styles.modalProductMeta}>
                    <small dir="ltr">{toLatinNum(product.id)}</small>
                    <Badge
                      text={`${label.currentStock}: ${toLatinNum(balanceFor(product))}`}
                      variant={balanceFor(product) === 0 ? 'danger' : balanceFor(product) <= 3 ? 'warning' : 'success'}
                      size="sm"
                    />
                  </div>
                </div>
              </div>
              <div className={styles.modalItemControls}>
                <label className={styles.modalQtyLabel}>
                  {label.quantityShort}
                  <input aria-label={`${label.quantity} ${product.name}`} type="number" min="1" step="1" inputMode="numeric" value={quantities[product.id] ?? ''} aria-invalid={String(quantities[product.id] ?? '').trim() !== '' && (!Number.isInteger(Number(quantities[product.id])) || Number(quantities[product.id]) < 1)} aria-describedby={String(quantities[product.id] ?? '').trim() !== '' && (!Number.isInteger(Number(quantities[product.id])) || Number(quantities[product.id]) < 1) ? 'restock-quantity-error' : undefined} className={styles.modalQtyInput} onChange={(event) => {
                  const nextQuantities = { ...quantities, [product.id]: event.target.value };
                  setQuantities(nextQuantities);
                  const invalid = selectedProducts.some((selectedProduct) => {
                    const rawQuantity = String(nextQuantities[selectedProduct.id] ?? '').trim();
                    return rawQuantity !== '' && (!Number.isInteger(Number(rawQuantity)) || Number(rawQuantity) < 1);
                  });
                  if (invalid) setActionError(label.invalid);
                  else setActionError((current) => current === label.invalid ? '' : current);
                }} />
                </label>
                <Button type="button" size="sm" variant="ghost" icon={Trash2} aria-label={`${english ? 'Remove' : 'حذف'} ${product.name}`} onClick={() => toggleProduct(product.id)} />
              </div>
            </article>
          ))}
        </form>
      </Modal>
    </div>
  );
}
