import { useMemo, useState } from 'react';
import { Check, Package, Search, X } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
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
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [quantities, setQuantities] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const label = english
    ? {
        title: 'Inventory', description: 'Search current balances and request stock for several products at once.', search: 'Search inventory',
        placeholder: 'Search by name, details, or product ID', product: 'Product', balance: 'Current balance', select: 'Request restock for',
        selected: 'selected for restock', review: 'Review selected items', empty: 'No matching products', emptyDescription: 'Try another name or product ID.',
        loading: 'Loading inventory...', error: 'Inventory could not be loaded. Refresh and try again.', noProducts: 'No products are available.',
        dialog: 'Multi-item restock request', current: 'Current balance', quantity: 'Quantity requested for', optional: 'Optional. Leave blank for the manager to estimate.',
        managerEstimate: 'Leave quantity blank for the manager to estimate. A blank value is not zero.', cancel: 'Cancel', submit: 'Submit restock request',
        invalid: 'Quantity must be a whole number greater than zero, or left blank.', submitted: 'Restock request submitted. Track it in My Requests.',
        submitError: 'The restock request could not be submitted. Check your connection and try again.', openRequests: 'My Requests',
      }
    : {
        title: 'إدارة المخزون', description: 'ابحث عن الرصيد الحالي واطلب تعبئة عدة أصناف معاً.', search: 'البحث في المخزون',
        placeholder: 'ابحث بالاسم أو المواصفات أو رقم الصنف', product: 'صنف', balance: 'الرصيد الحالي', select: 'طلب تعبئة',
        selected: 'أصناف محددة للتعبئة', review: 'مراجعة الأصناف المحددة', empty: 'لا توجد أصناف مطابقة', emptyDescription: 'جرّب اسماً أو رقم صنف آخر.',
        loading: 'جارٍ تحميل المخزون...', error: 'تعذّر تحميل المخزون. حدّث الصفحة ثم حاول مجدداً.', noProducts: 'لا توجد أصناف متاحة.',
        dialog: 'طلب تعبئة متعدد الأصناف', current: 'الرصيد الحالي', quantity: 'الكمية المطلوبة لـ', optional: 'اختيارية. اتركها فارغة ليقدّر المدير الكمية.',
        managerEstimate: 'اترك الكمية فارغة ليقدّرها المدير. الخانة الفارغة لا تعني صفراً.', cancel: 'إلغاء', submit: 'إرسال طلب التعبئة',
        invalid: 'يجب أن تكون الكمية عدداً صحيحاً أكبر من صفر، أو اتركها فارغة.', submitted: 'أُرسل طلب التعبئة. يمكنك متابعته في طلباتي.',
        submitError: 'تعذّر إرسال طلب التعبئة. تحقق من الاتصال ثم أعد المحاولة.', openRequests: 'طلباتي',
      };

  const balanceFor = (product) => Number(product.stock ?? product.own_stock ?? 0);
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
    if (!query) return products;
    return products.filter((product) => `${product.name} ${product.id} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''}`
      .toLocaleLowerCase(english ? 'en' : 'ar').includes(query));
  }, [english, products, search]);
  const selectedProducts = products.filter((product) => selectedIds.has(product.id));

  function toggleProduct(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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

      <section className={styles.catalog} aria-label={label.title}>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.visuallyHidden}>{label.search}</span>
            <input aria-label={label.search} placeholder={label.placeholder} value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <span className={styles.count}><bdi dir="ltr">{toLatinNum(filteredProducts.length)}</bdi> {label.product}</span>
        </div>

        {productsResource.error ? <p className={styles.error} role="alert">{label.error}</p> : null}
        {productsResource.isLoading ? <p className={styles.loading} role="status">{label.loading}</p> : null}
        {!productsResource.isLoading && !productsResource.error && filteredProducts.length === 0 ? (
          <EmptyState icon={Package} title={products.length ? label.empty : label.noProducts} description={products.length ? label.emptyDescription : ''} />
        ) : null}
        {!productsResource.isLoading && filteredProducts.length > 0 ? (
          <div className={styles.productList}>
            {filteredProducts.map((product) => {
              const checked = selectedIds.has(product.id);
              const stock = balanceFor(product);
              return (
                <article className={`${styles.product} ${checked ? styles.productSelected : ''}`} key={product.id}>
                  <ProductImage product={product} />
                  <div className={styles.productInfo}>
                    <h2>{product.name}</h2>
                    <p>{product.details || (english ? 'No product details' : 'لا توجد مواصفات مسجلة')}</p>
                    <span className={styles.productId} dir="ltr">#{toLatinNum(product.id)}</span>
                  </div>
                  <div className={styles.balance}><span>{label.balance}</span><strong dir="ltr">{toLatinNum(stock)}</strong></div>
                  <label className={styles.selectProduct}>
                    <input type="checkbox" aria-label={`${label.select} ${product.name}`} checked={checked} onChange={() => toggleProduct(product.id)} />
                    <span>{checked ? (english ? 'Selected' : 'محدد') : (english ? 'Select' : 'تحديد')}</span>
                  </label>
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      {selectedProducts.length > 0 ? (
        <div className={styles.selectionBar} role="region" aria-label={english ? 'Restock selection' : 'الأصناف المحددة للتعبئة'}>
          <span><strong dir="ltr">{toLatinNum(selectedProducts.length)}</strong> {label.selected}</span>
          <Button icon={Check} onClick={() => { setActionError(''); setModalOpen(true); }}>{`${label.review} (${toLatinNum(selectedProducts.length)})`}</Button>
        </div>
      ) : null}

      <Modal isOpen={modalOpen} onClose={closeModal} title={label.dialog} size="lg" closeOnBackdrop={!submitting} footer={(
        <div className={styles.modalFooter}>
          <p>{label.managerEstimate}</p>
          <div><Button variant="ghost" onClick={closeModal} disabled={submitting}>{label.cancel}</Button><Button type="submit" form="restock-form" icon={Check} loading={submitting}>{label.submit}</Button></div>
        </div>
      )}>
        <form id="restock-form" className={styles.modalForm} onSubmit={submitRequest}>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
          <p className={styles.modalHint}>{label.optional}</p>
          {selectedProducts.map((product) => (
            <article className={styles.modalProduct} key={product.id}>
              <ProductImage product={product} />
              <div className={styles.modalProductInfo}>
                <h3>{product.name}</h3>
                <p>{label.current}: <bdi dir="ltr">{toLatinNum(balanceFor(product))}</bdi></p>
              </div>
              <label className={styles.quantityField}>
                <span>{label.quantity} {product.name}</span>
                <input aria-label={`${label.quantity} ${product.name}`} type="number" step="any" inputMode="numeric" value={quantities[product.id] ?? ''} onChange={(event) => {
                  setQuantities((current) => ({ ...current, [product.id]: event.target.value }));
                  setActionError('');
                }} />
              </label>
              <button type="button" className={styles.remove} aria-label={`${english ? 'Remove' : 'إزالة'} ${product.name}`} onClick={() => toggleProduct(product.id)}><X size={18} /></button>
            </article>
          ))}
        </form>
      </Modal>
    </div>
  );
}
