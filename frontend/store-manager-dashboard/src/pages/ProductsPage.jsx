import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Boxes, Check, ClipboardList, FileDown, Grid2X2, ImagePlus, List, Minus, Package, Pencil, Plus, Printer, QrCode, RefreshCw, Search, Truck, X } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import QrCodePreview from '../components/products/QrCodePreview.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, toArabicNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ProductsPage.module.css';

const StockTransfersPage = lazy(() => import('./StockTransfersPage.jsx'));

const STATUS_LABELS = {
  pending: 'بانتظار المراجعة',
  approved: 'تم الاعتماد',
  linked: 'تم الربط بالبطاقة القائمة',
  rejected: 'مرفوض',
};

const INITIAL_FORM = { name: '', details: '', price: '', quantity: '' };
const QR_PREVIEW_CODE = 'QR-DA-XXX';

function westernNumber(value) {
  return String(value).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function displayNumber(value, english) {
  return english ? westernNumber(toArabicNum(value)) : toArabicNum(value);
}

function displayCurrency(value, english) {
  if (!english) return formatCurrency(value);
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toLocaleString('en-US')} $`;
}

function displayQrCurrency(value, english) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const formatted = Number(value).toLocaleString('en-US');
  return english ? `$${formatted}` : `${formatted} $`;
}

function statusLabel(status, english) {
  const labels = english ? {
    pending: 'Pending review',
    approved: 'Approved',
    linked: 'Linked to existing product',
    rejected: 'Rejected',
  } : STATUS_LABELS;
  return labels[status] || status;
}

function statusVariant(status) {
  if (status === 'pending') return 'warning';
  if (status === 'rejected') return 'danger';
  return 'success';
}

function ProductImage({ image, name, className, english }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(image);
  return src && !failed
    ? <img className={className} src={src} alt={name} onError={() => setFailed(true)} />
    : <div className={className} aria-label={`${english ? 'No image for' : 'لا توجد صورة لـ'} ${name}`}><Package size={22} aria-hidden="true" /></div>;
}

function LabelQuantityStepper({ value, onChange, label, english, max = 1000 }) {
  return (
    <div className={styles.qrStepper} role="group" aria-label={label} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      {english ? (
        <>
          <button type="button" aria-label="Increase label count" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
            <Plus size={14} aria-hidden="true" />
          </button>
          <span aria-live="polite"><bdi>{displayNumber(value, english)}</bdi></span>
          <button type="button" aria-label="Decrease label count" disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}>
            <Minus size={14} aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <button type="button" aria-label="تقليل عدد الملصقات" disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}>
            <Minus size={14} aria-hidden="true" />
          </button>
          <span aria-live="polite"><bdi>{displayNumber(value, english)}</bdi></span>
          <button type="button" aria-label="زيادة عدد الملصقات" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
            <Plus size={14} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}

function QrFormatPills({ format, onChange, english, showDimensions = false }) {
  const formats = english ? ['thermal', 'a4'] : ['a4', 'thermal'];
  const labels = {
    a4: 'A4',
    thermal: english ? (showDimensions ? 'Thermal 50×30' : 'Thermal') : (showDimensions ? 'حراري 50×30' : 'حراري'),
  };
  return (
    <div className={styles.qrFormatPills} role="group" aria-label={english ? 'Label format' : 'مقاس الملصق'} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      {formats.map((value) => (
        <button key={value} type="button" aria-pressed={format === value} onClick={() => onChange(value)}>{labels[value]}</button>
      ))}
    </div>
  );
}

export default function ProductsPage({ navigationOptions = {}, embedded = false, onTabChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const { storeName } = useAuth();
  const { request } = useStoreManager();
  const productsResource = useStoreResource('products');
  const requestsResource = useStoreResource('productRequests');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const requests = useMemo(() => requestsResource.data?.requests ?? [], [requestsResource.data]);

  const [tab, setTab] = useState(() => ['transfers', 'requests'].includes(navigationOptions.tab) ? navigationOptions.tab : 'catalog');
  useEffect(() => {
    if (navigationOptions.tab === 'transfers') setTab('transfers');
  }, [navigationOptions]);
  const [view, setView] = useState('table');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [kind, setKind] = useState('existing');
  const [requestType, setRequestType] = useState('addition');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [image, setImage] = useState(null);
  const imagePreview = useMemo(() => image ? URL.createObjectURL(image) : '', [image]);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [qrEnabled, setQrEnabled] = useState(true);
  const [selectedQrIds, setSelectedQrIds] = useState([]);
  const [singleQrProductId, setSingleQrProductId] = useState(null);
  const [singleLabelQuantity, setSingleLabelQuantity] = useState(1);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrFormat, setQrFormat] = useState('a4');
  const [labelQuantities, setLabelQuantities] = useState({});
  const [creatingLabels, setCreatingLabels] = useState(false);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const filteredProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
    if (!normalizedSearch) return products;
    return products.filter((product) =>
      `${product.name} ${product.id} ${product.details ?? ''} ${product.category?.name ?? ''}`
        .toLocaleLowerCase(english ? 'en' : 'ar')
        .includes(normalizedSearch),
    );
  }, [english, products, search]);

  function closeModal() {
    if (submitting) return;
    setModalOpen(false);
    setSelectedProduct(null);
    setForm(INITIAL_FORM);
    setImage(null);
    setQrEnabled(true);
    setActionError('');
  }

  function openIntake(product = null) {
    setKind(product ? 'existing' : 'new');
    setRequestType('addition');
    setSelectedProduct(product);
    setForm(INITIAL_FORM);
    setImage(null);
    setQrEnabled(true);
    setActionError('');
    setModalOpen(true);
  }

  function openModification(product) {
    setKind('existing');
    setRequestType('modification');
    setSelectedProduct(product);
    setForm({
      name: product.name ?? '',
      details: product.details ?? '',
      price: String(product.price ?? ''),
      quantity: '',
    });
    setImage(null);
    setActionError('');
    setModalOpen(true);
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function chooseImage(file) {
    setImage(file || null);
  }

  async function submitRequest(event) {
    event.preventDefault();
    setActionError('');
    setSubmitting(true);
    const body = new FormData();
    body.append('type', requestType);
    if (selectedProduct) body.append('product_id', String(selectedProduct.id));
    if (requestType === 'addition') body.append('quantity', form.quantity);
    if (requestType === 'addition' && kind === 'new') body.append('qr_enabled', qrEnabled ? '1' : '0');
    if (kind === 'new' || requestType === 'modification') {
      body.append('name', form.name.trim());
      body.append('details', form.details.trim());
      body.append('price', form.price);
      if (image) body.append('image', image);
    }

    try {
      const result = await request('submitProductRequest', body);
      showToast({ message: english ? `Request ${result.request.number} was sent for review.` : `أُرسل الطلب ${result.request.number} للمراجعة`, type: 'success' });
      setModalOpen(false);
      setSelectedProduct(null);
      setForm(INITIAL_FORM);
      setImage(null);
      setQrEnabled(true);
      productsResource.refresh();
      requestsResource.refresh();
      if (onTabChange) onTabChange('requests');
      else setTab('requests');
    } catch (error) {
      console.error('ProductsPage.submitRequest: intake request failed', {
        productId: selectedProduct?.id ?? null,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422
        ? (english ? 'Check the required fields and quantity, then submit again.' : 'راجع الحقول المطلوبة والكمية، ثم أعد الإرسال.')
        : (english ? 'Could not send the request. Check the connection and try again.' : 'تعذّر إرسال الطلب. تحقق من الاتصال ثم أعد المحاولة.'));
    } finally {
      setSubmitting(false);
    }
  }

  function toggleQrSelection(product) {
    if (!product.qr_code) return;
    setSelectedQrIds((current) => current.includes(product.id)
      ? current.filter((id) => id !== product.id)
      : [...current, product.id]);
  }

  const selectedQrProducts = useMemo(() => {
    const selected = new Set(selectedQrIds);
    return products.filter((product) => selected.has(product.id) && product.qr_code);
  }, [products, selectedQrIds]);

  const singleQrProduct = products.find((product) => product.id === singleQrProductId && product.qr_code) ?? null;

  function openSingleQrModal(product) {
    if (!product.qr_code) return;
    setQrFormat('a4');
    setSingleLabelQuantity(1);
    setSingleQrProductId(product.id);
  }

  function openQrModal() {
    setLabelQuantities(Object.fromEntries(selectedQrProducts.map((product) => [product.id, 1])));
    setQrFormat('a4');
    setQrModalOpen(true);
  }

  async function exportLabels(action, productsToPrint = selectedQrProducts, quantitiesById = labelQuantities) {
    if (!productsToPrint.length || creatingLabels) return;
    setCreatingLabels(true);
    try {
      const { generateQrCodeImage } = await import('../utils/qrCodeImage.js');
      const labels = await Promise.all(productsToPrint.map(async (product) => ({
        ...product,
        quantity: Math.max(1, Math.min(1000, Number(quantitiesById[product.id]) || 1)),
        qrImage: (await generateQrCodeImage(product.qr_code)).dataUrl,
      })));
      const { loadPdfRenderer } = await import('../utils/pdf/loadPdfRenderer.js');
      const { pdf } = await loadPdfRenderer();
      const { default: QrLabelsDocument } = await import('../utils/pdf/QrLabelsDocument.jsx');
      const blob = await pdf(<QrLabelsDocument labels={labels} format={qrFormat} language={english ? 'en' : 'ar'} />).toBlob();
      const url = URL.createObjectURL(blob);

      if (action === 'download') {
        const link = window.document.createElement('a');
        link.href = url;
        link.download = `damascene-art-qr-labels-${qrFormat}.pdf`;
        window.document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        const frame = window.document.createElement('iframe');
        frame.title = english ? 'QR label print preview' : 'معاينة طباعة ملصقات QR';
        frame.setAttribute('aria-hidden', 'true');
        frame.style.position = 'fixed';
        frame.style.width = '1px';
        frame.style.height = '1px';
        frame.style.border = '0';
        frame.style.opacity = '0';
        frame.onload = () => {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          window.setTimeout(() => {
            frame.remove();
            URL.revokeObjectURL(url);
          }, 60_000);
        };
        frame.src = url;
        window.document.body.appendChild(frame);
      }
      showToast({ message: english ? 'QR labels are ready.' : 'جهزت ملصقات QR.', type: 'success' });
    } catch (error) {
      console.error('ProductsPage.exportLabels: PDF generation failed', { message: error?.message });
      showToast({ message: english ? 'Could not create the label PDF. Try again.' : 'تعذّر إنشاء ملف الملصقات، حاول مرة أخرى.', type: 'error' });
    } finally {
      setCreatingLabels(false);
    }
  }

  const modalTitle = requestType === 'modification'
    ? (english ? 'Request product card change' : 'طلب تعديل بطاقة الصنف')
    : kind === 'new' ? (english ? 'Suggest a new product' : 'اقتراح صنف جديد') : (english ? 'Add incoming stock' : 'إضافة بضاعة واردة');
  const selectedLabelCount = selectedQrProducts.reduce((count, product) => count + Math.max(1, Math.min(1000, Number(labelQuantities[product.id]) || 1)), 0);

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <Package size={25} aria-hidden="true" />
          <div>
            <h1>{english ? 'Product management' : 'إدارة المنتجات'}</h1>
            <p>{english ? 'Shared product cards and stock for this location.' : 'بطاقات مشتركة ورصيد مستقل لهذا الموقع.'}</p>
          </div>
        </div>
        {tab === 'catalog' ? (
          <div className={styles.headerActions}>
            <div className={styles.viewToggle} role="group" aria-label={english ? 'Product view' : 'طريقة عرض المنتجات'}>
              <button type="button" aria-label={english ? 'Table view' : 'عرض الجدول'} aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={18} /></button>
              <button type="button" aria-label={english ? 'Grid view' : 'عرض الشبكة'} aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={18} /></button>
            </div>
            <Button icon={Plus} onClick={() => openIntake()}>{english ? 'Add new product' : 'إضافة صنف جديد'}</Button>
            <Button variant="outline" icon={Boxes} onClick={() => setTab('intake')}>{english ? 'Add stock to existing product' : 'إضافة بضاعة لصنف موجود'}</Button>
          </div>
        ) : tab === 'requests' ? (
          <Button variant="outline" icon={RefreshCw} onClick={requestsResource.refresh} disabled={requestsResource.isLoading}>{english ? 'Refresh requests' : 'تحديث الطلبات'}</Button>
        ) : null}
      </header>

      {!embedded ? <nav className={styles.tabs} aria-label={english ? 'Product management' : 'إدارة المنتجات'}>
        <button type="button" aria-current={tab === 'catalog' ? 'page' : undefined} onClick={() => setTab('catalog')}><Package size={17} />{english ? 'Products' : 'المنتجات'}</button>
        <button type="button" aria-current={tab === 'intake' ? 'page' : undefined} onClick={() => setTab('intake')}><Boxes size={17} />{english ? 'Add stock' : 'إضافة البضاعة'}</button>
        <button type="button" aria-current={tab === 'requests' ? 'page' : undefined} onClick={() => setTab('requests')}><ClipboardList size={17} />{english ? 'My requests' : 'طلباتي'}<span>{displayNumber(requests.length, english)}</span></button>
        <button type="button" aria-current={tab === 'transfers' ? 'page' : undefined} onClick={() => setTab('transfers')}><Truck size={17} />{english ? 'Stock transfers' : 'تحويلات البضاعة'}</button>
      </nav> : null}

      {tab === 'catalog' ? (
        <section className={styles.section} aria-labelledby="catalog-heading">
          <div className={styles.sectionHeader}>
            <div><h2 id="catalog-heading">{english ? 'Product cards' : 'بطاقات الأصناف'}</h2><p>{english ? `Displayed stock belongs to ${storeName} only.` : `الرصيد المعروض يخص ${storeName} فقط.`}</p></div>
            <label className={styles.search}>
              <Search size={17} aria-hidden="true" />
              <span className={styles.visuallyHidden}>{english ? 'Search products' : 'البحث في المنتجات'}</span>
              <input aria-label={english ? 'Search products' : 'البحث في المنتجات'} placeholder={english ? 'Search by name or details' : 'ابحث بالاسم أو المواصفات'} value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
          </div>

          {selectedQrProducts.length ? (
            <div className={styles.qrSelectionBar} role="region" aria-label={english ? 'QR label selection' : 'تحديد ملصقات QR'}>
              <span className={styles.qrSelectionSummary}><QrCode size={17} aria-hidden="true" /><span>{english ? `${westernNumber(selectedQrProducts.length)} selected for QR labels` : `محدد ${westernNumber(selectedQrProducts.length)} صنف لطباعة QR`}</span></span>
              <div className={styles.qrSelectionActions}>
                <Button size="sm" variant="outline" icon={Printer} onClick={openQrModal}>
                  {english ? `Review and print (${westernNumber(selectedQrProducts.length)})` : `مراجعة وطباعة (${westernNumber(selectedQrProducts.length)})`}
                </Button>
                <button type="button" className={styles.clearQrSelection} aria-label={english ? 'Clear selection' : 'إلغاء تحديد الكل'} title={english ? 'Clear all selected products' : 'إلغاء تحديد جميع الأصناف'} onClick={() => setSelectedQrIds([])}><X size={16} aria-hidden="true" /></button>
              </div>
            </div>
          ) : null}

          {productsResource.error ? <p className={styles.error} role="alert">{english ? 'Could not load products. Refresh the page or check the connection.' : 'تعذّر تحميل المنتجات. حدّث الصفحة أو تحقق من الاتصال.'}</p> : null}
          {productsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading product cards...' : 'جاري تحميل بطاقات الأصناف...'}</div> : null}
          {!productsResource.isLoading && !productsResource.error && filteredProducts.length === 0 ? (
            <EmptyState icon={Boxes} title={products.length ? (english ? 'No matching results' : 'لا توجد نتائج مطابقة') : (english ? 'No product cards yet' : 'لا توجد بطاقات أصناف بعد')} description={products.length ? (english ? 'Try another search.' : 'جرّب كلمة بحث أخرى.') : (english ? 'Approved cards appear here after they are added to the catalog.' : 'تظهر البطاقات المعتمدة هنا عند إضافتها إلى الكتالوج.')} actionLabel={english ? 'Suggest a new product' : 'اقتراح صنف جديد'} onAction={() => openIntake()} />
          ) : null}

          {!productsResource.isLoading && filteredProducts.length > 0 && view === 'table' ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th scope="col">{english ? 'Product' : 'الصنف'}</th><th scope="col">{english ? 'Category' : 'التصنيف'}</th><th scope="col">{english ? 'Shared price' : 'السعر المشترك'}</th><th scope="col">{english ? 'Location stock' : 'رصيد الموقع'}</th><th scope="col">{english ? 'Actions' : 'الإجراءات'}</th></tr></thead>
                <tbody>{filteredProducts.map((product) => (
                  <tr key={product.id}>
                    <td><div className={styles.productCell}><ProductImage image={product.image} name={product.name} className={styles.thumb} english={english} /><span><strong>{product.name}</strong><small>{product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</small></span></div></td>
                    <td>{product.category?.name || (english ? 'Uncategorized' : 'غير مصنف')}</td>
                    <td>{displayCurrency(product.price, english)}</td>
                    <td><bdi>{displayNumber(product.stock ?? 0, english)}</bdi> {english ? 'units' : 'قطعة'}</td>
                    <td><div className={styles.rowActions}><Button size="sm" variant="outline" icon={Plus} onClick={() => openIntake(product)}>{english ? 'Add stock' : 'إضافة بضاعة'}</Button><Button size="sm" variant="ghost" icon={Pencil} onClick={() => openModification(product)}>{english ? 'Request change' : 'طلب تعديل'}</Button><div className={styles.qrRowActions}><button type="button" className={`${styles.quickQrIconBtn} ${selectedQrIds.includes(product.id) ? styles.quickQrIconBtnActive : ''}`} aria-pressed={selectedQrIds.includes(product.id)} aria-label={selectedQrIds.includes(product.id) ? (english ? `Remove QR label for ${product.name}` : `إزالة ملصق QR للصنف ${product.name}`) : (english ? `Select QR label for ${product.name}` : `تحديد ملصق QR للصنف ${product.name}`)} disabled={!product.qr_code} onClick={() => toggleQrSelection(product)}><QrCode size={16} aria-hidden="true" /></button><ActionMenu label={english ? 'Options' : 'خيارات'} actions={[{ label: english ? 'Print QR labels' : 'طباعة ملصقات QR', icon: Printer, disabled: !product.qr_code, onClick: () => openSingleQrModal(product) }]} /></div></div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : null}

          {!productsResource.isLoading && filteredProducts.length > 0 && view === 'grid' ? (
            <div className={styles.grid}>{filteredProducts.map((product) => (
              <article className={styles.productCard} key={product.id}>
                <ProductImage image={product.image} name={product.name} className={styles.cardImage} english={english} />
                <div className={styles.cardBody}>
                  <div className={styles.cardHeading}><h3>{product.name}</h3><Badge text={product.category?.name || (english ? 'Uncategorized' : 'غير مصنف')} variant="gold" size="sm" /></div>
                  <p>{product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
                  <div className={styles.cardFacts}><strong>{displayCurrency(product.price, english)}</strong><span>{english ? 'Location stock:' : 'رصيد الموقع:'} <bdi>{displayNumber(product.stock ?? 0, english)}</bdi></span></div>
                  <div className={styles.rowActions}><Button size="sm" variant="outline" icon={Plus} onClick={() => openIntake(product)}>{english ? 'Add stock' : 'إضافة بضاعة'}</Button><Button size="sm" variant="ghost" icon={Pencil} onClick={() => openModification(product)}>{english ? 'Request change' : 'طلب تعديل'}</Button><div className={styles.qrRowActions}><button type="button" className={`${styles.quickQrIconBtn} ${selectedQrIds.includes(product.id) ? styles.quickQrIconBtnActive : ''}`} aria-pressed={selectedQrIds.includes(product.id)} aria-label={selectedQrIds.includes(product.id) ? (english ? `Remove QR label for ${product.name}` : `إزالة ملصق QR للصنف ${product.name}`) : (english ? `Select QR label for ${product.name}` : `تحديد ملصق QR للصنف ${product.name}`)} disabled={!product.qr_code} onClick={() => toggleQrSelection(product)}><QrCode size={16} aria-hidden="true" /></button><ActionMenu label={english ? 'Options' : 'خيارات'} actions={[{ label: english ? 'Print QR labels' : 'طباعة ملصقات QR', icon: Printer, disabled: !product.qr_code, onClick: () => openSingleQrModal(product) }]} /></div></div>
                </div>
              </article>
            ))}</div>
          ) : null}
        </section>
      ) : tab === 'intake' ? (
        <section className={styles.section} aria-labelledby="intake-heading">
          <div className={styles.sectionHeader}>
            <div><h2 id="intake-heading">{english ? 'Choose an existing product' : 'اختر الصنف الموجود'}</h2><p>{english ? `Choose a product card to add stock to ${storeName}.` : `اختر بطاقة الصنف لإضافة دفعة إلى ${storeName}.`}</p></div>
            <label className={styles.search}>
              <Search size={17} aria-hidden="true" />
              <span className={styles.visuallyHidden}>{english ? 'Search products' : 'البحث عن صنف'}</span>
              <input aria-label={english ? 'Search products' : 'البحث عن صنف'} placeholder={english ? 'Search by name, card number, or details' : 'ابحث بالاسم أو رقم البطاقة أو المواصفات'} value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <Button icon={Plus} onClick={() => openIntake()}>{english ? 'Suggest a new product' : 'اقتراح صنف جديد'}</Button>
            {embedded ? <Button variant="outline" onClick={() => setTab('catalog')}>{english ? 'Back to products' : 'رجوع للمنتجات'}</Button> : null}
          </div>
          {productsResource.error ? <p className={styles.error} role="alert">{english ? 'Could not load products. Refresh the page or check the connection.' : 'تعذّر تحميل المنتجات. حدّث الصفحة أو تحقق من الاتصال.'}</p> : null}
          {productsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading product cards...' : 'جاري تحميل بطاقات الأصناف...'}</div> : null}
          {!productsResource.isLoading && !productsResource.error && !filteredProducts.length ? <EmptyState icon={Boxes} title={english ? 'No matching products' : 'لا توجد أصناف مطابقة'} description={english ? 'Try another search or suggest a product.' : 'جرّب كلمة بحث أخرى أو اقترح صنفًا جديدًا.'} actionLabel={english ? 'Suggest a new product' : 'اقتراح صنف جديد'} onAction={() => openIntake()} /> : null}
          {!productsResource.isLoading && filteredProducts.length > 0 ? <div className={styles.grid}>{filteredProducts.map((product) => (
            <button type="button" className={styles.intakeCard} key={product.id} onClick={() => openIntake(product)} aria-label={english ? `Add a stock batch for ${product.name}` : `إضافة دفعة ${product.name}`}>
              <ProductImage image={product.image} name={product.name} className={styles.cardImage} english={english} />
              <span className={styles.intakeCardBody}><strong>{product.name}</strong><small>#{displayNumber(product.id, english)} · {product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</small><span>{english ? `Stock at ${storeName}:` : `رصيد ${storeName}:`} {displayNumber(product.stock ?? 0, english)} {english ? 'units' : 'قطعة'}</span><span>{displayCurrency(product.price, english)} · {english ? 'Add stock' : 'إضافة دفعة'}</span></span>
            </button>
          ))}</div> : null}
        </section>
      ) : tab === 'transfers' ? (
        <Suspense fallback={(
          <div className={styles.loading} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} role="status">
            {english ? 'Loading transfers...' : 'جارٍ تحميل التحويلات...'}
          </div>
        )}>
          <StockTransfersPage navigationOptions={navigationOptions} embedded />
        </Suspense>
      ) : (
        <section className={styles.section} aria-labelledby="requests-heading">
          <div className={styles.sectionHeader}><div><h2 id="requests-heading">{english ? 'Requests from this location' : 'طلبات هذا الموقع'}</h2><p>{english ? 'Stock changes only after reviewer approval.' : 'تُضاف الكمية بعد اعتماد المراجع فقط.'}</p></div></div>
          {requestsResource.error ? <p className={styles.error} role="alert">{english ? 'Could not load requests. Refresh and try again.' : 'تعذّر تحميل الطلبات. حدّث القائمة ثم أعد المحاولة.'}</p> : null}
          {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
          {!requestsResource.isLoading && requests.length === 0 ? <EmptyState icon={ClipboardList} title={english ? 'No requests yet' : 'لا توجد طلبات'} description={english ? 'Product additions and changes you submit will appear here.' : 'سيظهر هنا كل طلب إضافة أو تعديل أرسلته.'} /> : null}
          {!requestsResource.isLoading && requests.length > 0 ? <div className={styles.requestList}>{requests.map((requestItem) => (
            <article className={styles.requestRow} key={requestItem.id}>
              <ProductImage image={requestItem.proposal?.image || requestItem.product?.image} name={requestItem.proposal?.name || requestItem.product?.name || (english ? 'Product' : 'صنف')} className={styles.requestImage} english={english} />
              <div className={styles.requestInfo}>
                <div className={styles.requestTitle}><h3>{requestItem.proposal?.name || requestItem.product?.name || requestItem.resolved_product?.name || (english ? 'Product card' : 'بطاقة صنف')}</h3><Badge text={statusLabel(requestItem.status, english)} variant={statusVariant(requestItem.status)} /></div>
                <p>{requestItem.number} · {requestItem.type === 'modification' ? (english ? 'Product card change' : 'طلب تعديل بطاقة') : (english ? `Incoming quantity: ${displayNumber(requestItem.quantity, english)}` : `كمية واردة: ${displayNumber(requestItem.quantity, english)}`)}</p>
                {requestItem.reviewer ? <p>{english ? `Reviewed by ${requestItem.reviewer.name}` : `حسمه ${requestItem.reviewer.name}`}{requestItem.decision === 'link' ? (english ? ` and linked to ${requestItem.resolved_product?.name || 'an existing product'}` : ` بالربط إلى ${requestItem.resolved_product?.name || 'بطاقة قائمة'}`) : ''}</p> : <p>{english ? 'Awaiting review by a store or online manager' : 'بانتظار مراجعة مدير المتاجر أو مدير الأونلاين'}</p>}
                {requestItem.rejection_reason ? <p className={styles.rejection}>{english ? `Reason: ${requestItem.rejection_reason}` : `سبب الرفض: ${requestItem.rejection_reason}`}</p> : null}
              </div>
              <span className={styles.date}>{requestItem.created_at ? new Intl.DateTimeFormat(english ? 'en' : 'ar-SY', { dateStyle: 'medium' }).format(new Date(requestItem.created_at)) : ''}</span>
            </article>
          ))}</div> : null}
        </section>
      )}

      <Modal isOpen={modalOpen} onClose={closeModal} title={modalTitle} size="lg" theme={preferences.theme} closeLabel={english ? 'Close' : 'إغلاق'} closeOnBackdrop={!submitting} footer={(
        <div className={styles.modalFooter}>
          <span>{requestType === 'modification'
            ? (english ? 'The shared product card changes after approval.' : 'تتغير البطاقة المشتركة بعد الاعتماد.')
            : (english ? `Location: ${storeName}. Stock changes after approval.` : `الموقع: ${storeName}. يتغير الرصيد بعد الاعتماد.`)}</span>
          <div><Button variant="ghost" onClick={closeModal} disabled={submitting}>{english ? 'Cancel' : 'إلغاء'}</Button><Button type="submit" form="intake-form" icon={Check} loading={submitting}>{requestType === 'modification' ? (english ? 'Send change request' : 'إرسال طلب التعديل') : (english ? 'Send for review' : 'إرسال للمراجعة')}</Button></div>
        </div>
      )}>
        <form id="intake-form" className={styles.form} onSubmit={submitRequest}>
          {selectedProduct ? <div className={styles.selectedProduct}><ProductImage image={selectedProduct.image} name={selectedProduct.name} className={styles.selectedImage} english={english} /><div><strong>{selectedProduct.name}</strong><p>{selectedProduct.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p><span>{displayCurrency(selectedProduct.price, english)}</span></div></div> : null}
          {kind === 'new' || requestType === 'modification' ? <>
            <label className={styles.field}>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={form.name} onChange={(event) => updateField('name', event.target.value)} /></label>
            <label className={styles.field}>{english ? 'Material and details' : 'المادة والمواصفات'}<textarea required maxLength={10000} rows={3} value={form.details} onChange={(event) => updateField('details', event.target.value)} /></label>
            <label className={styles.field}>{english ? 'Suggested price' : 'السعر المقترح'}<input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => updateField('price', event.target.value)} /></label>
            <label className={styles.upload}><ImagePlus size={20} aria-hidden="true" /><span>{image?.name || (kind === 'new' ? (english ? 'Product photo' : 'صورة الصنف') : (english ? 'Update photo, optional' : 'تحديث الصورة، اختياري'))}</span><input aria-label={english ? 'Product photo' : 'صورة الصنف'} required={kind === 'new' && !imagePreview} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseImage(event.target.files?.[0])} /></label>
            {imagePreview ? <img className={styles.imagePreview} src={imagePreview} alt={english ? 'Product photo preview' : 'معاينة صورة الصنف'} /> : null}
          </> : null}
          {kind === 'new' && requestType === 'addition' ? (
            <section className={styles.qrOptionCard} aria-labelledby="product-qr-heading" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
              <div className={styles.qrOptionHeader}>
                <div className={styles.qrOptionTitle}><QrCode size={19} aria-hidden="true" /><div><h3 id="product-qr-heading">{english ? 'Shared Product QR Code (Optional)' : 'رمز QR مشترك للصنف (اختياري)'}</h3><small>{english ? 'One code is shared across all units for POS scanning and label printing.' : 'رمز واحد مشترك بين كل وحدات الصنف لمسح البيع الحضوري وطباعة الملصقات.'}</small></div></div>
                <button type="button" className={styles.qrOptionToggle} aria-pressed={qrEnabled} onClick={() => setQrEnabled((enabled) => !enabled)}>{qrEnabled ? (english ? 'Enabled' : 'مفعّل') : (english ? 'Enable QR' : 'تفعيل QR')}</button>
              </div>
              {qrEnabled ? (
                <div className={styles.qrOptionPreview}>
                  <QrCodePreview value={QR_PREVIEW_CODE} size={68} className={styles.qrPreviewImage} label={english ? 'QR label example' : 'مثال رمز QR للملصق'} />
                  <bdi className={styles.qrCodeBadgeLarge}>{QR_PREVIEW_CODE}</bdi>
                </div>
              ) : null}
            </section>
          ) : null}
          {requestType === 'addition' ? <label className={styles.field}>{english ? 'Incoming quantity' : 'الكمية الواردة'}<input required type="number" min="1" step="1" inputMode="numeric" value={form.quantity} onChange={(event) => updateField('quantity', event.target.value)} /></label> : null}
          <label className={styles.field}>{english ? 'Stock location' : 'موقع الكمية'}<input readOnly value={storeName} /></label>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(singleQrProduct)}
        onClose={() => { if (!creatingLabels) setSingleQrProductId(null); }}
        title={english ? 'Print Single-Product QR Labels' : 'طباعة ملصقات QR لصنف واحد'}
        size="md"
        theme={preferences.theme}
        variant="approved-qr"
        dir={english ? 'ltr' : 'rtl'}
        closeLabel={english ? 'Close' : 'إغلاق'}
        closeOnBackdrop={!creatingLabels}
        footer={singleQrProduct ? (
          <div className={styles.qrModalFooter} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
            {english ? (
              <>
                <Button icon={FileDown} iconPosition="end" onClick={() => exportLabels('download', [singleQrProduct], { [singleQrProduct.id]: singleLabelQuantity })} loading={creatingLabels}>Download PDF</Button>
                <Button variant="outline" icon={Printer} iconPosition="end" onClick={() => exportLabels('print', [singleQrProduct], { [singleQrProduct.id]: singleLabelQuantity })} loading={creatingLabels}>Print</Button>
              </>
            ) : (
              <>
                <Button variant="outline" icon={Printer} onClick={() => exportLabels('print', [singleQrProduct], { [singleQrProduct.id]: singleLabelQuantity })} loading={creatingLabels}>طباعة</Button>
                <Button icon={FileDown} onClick={() => exportLabels('download', [singleQrProduct], { [singleQrProduct.id]: singleLabelQuantity })} loading={creatingLabels}>تنزيل PDF للمطبعة</Button>
              </>
            )}
          </div>
        ) : null}
      >
        {singleQrProduct ? (
          <div className={styles.qrModalContent} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
            <div className={styles.singleQrPreviewCard} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
              <div className={styles.singleQrMeta} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
                <div className={styles.qrLabelTitleRow}>
                  {english ? <><bdi className={styles.qrCodeBadgeLarge}>{singleQrProduct.qr_code}</bdi><strong>{singleQrProduct.name}</strong></> : <><strong>{singleQrProduct.name}</strong><bdi className={styles.qrCodeBadgeLarge}>{singleQrProduct.qr_code}</bdi></>}
                </div>
                <strong className={styles.singleQrPrice}>{displayQrCurrency(singleQrProduct.price, english)}</strong>
                <small>{english ? 'Shared QR across all units of this product.' : 'رمز QR واحد مشترك لكل وحدات هذا الصنف.'}</small>
              </div>
              <QrCodePreview value={singleQrProduct.qr_code} size={86} className={styles.singleQrPreview} label={english ? `QR code for ${singleQrProduct.name}` : `رمز QR للصنف ${singleQrProduct.name}`} />
            </div>
            <div className={styles.qrSheetToolbar} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
              {english ? (
                <>
                  <QrFormatPills format={qrFormat} onChange={setQrFormat} english={english} />
                  <div className={styles.qrQuantityBlock} lang="en" dir="ltr">
                    <LabelQuantityStepper value={singleLabelQuantity} onChange={setSingleLabelQuantity} label="Label quantity" english={english} />
                    <span>Number of labels</span>
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.qrQuantityBlock} lang="ar" dir="rtl">
                    <span>عدد الملصقات:</span>
                    <LabelQuantityStepper value={singleLabelQuantity} onChange={setSingleLabelQuantity} label="عدد الملصقات" english={english} />
                  </div>
                  <QrFormatPills format={qrFormat} onChange={setQrFormat} english={english} />
                </>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title={english ? `Print Batch QR Labels (${westernNumber(selectedLabelCount)})` : `طباعة ملصقات QR لعدة أصناف (${westernNumber(selectedLabelCount)} ملصق)`}
        size="md"
        theme={preferences.theme}
        variant="approved-qr"
        dir={english ? 'ltr' : 'rtl'}
        closeLabel={english ? 'Close' : 'إغلاق'}
        footer={(
          <div className={`${styles.qrModalFooter} ${styles.qrBatchModalFooter}`} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
            {english ? (
              <>
                <div className={styles.qrModalFooterActions} lang="en" dir="ltr">
                  <Button icon={FileDown} iconPosition="end" onClick={() => exportLabels('download')} loading={creatingLabels}>Download print PDF</Button>
                  <Button variant="outline" icon={Printer} iconPosition="end" onClick={() => exportLabels('print')} loading={creatingLabels}>Print</Button>
                </div>
                <QrFormatPills format={qrFormat} onChange={setQrFormat} english={english} showDimensions />
              </>
            ) : (
              <>
                <QrFormatPills format={qrFormat} onChange={setQrFormat} english={english} showDimensions />
                <div className={styles.qrModalFooterActions} lang="ar" dir="rtl">
                  <Button variant="outline" icon={Printer} onClick={() => exportLabels('print')} loading={creatingLabels}>طباعة</Button>
                  <Button icon={FileDown} onClick={() => exportLabels('download')} loading={creatingLabels}>تنزيل PDF للمطبعة</Button>
                </div>
              </>
            )}
          </div>
        )}
      >
        <div className={styles.qrModalContent} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
          <ul className={styles.qrLabelList} aria-label={english ? 'Selected products' : 'الأصناف المحددة'}>
            {selectedQrProducts.map((product) => (
              <li className={styles.qrLabelRow} key={product.id} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
                {english ? (
                  <LabelQuantityStepper value={Math.max(1, Math.min(1000, Number(labelQuantities[product.id]) || 1))} onChange={(value) => setLabelQuantities((current) => ({ ...current, [product.id]: value }))} label={`Labels for ${product.name}`} english={english} />
                ) : null}
                <span className={styles.qrLabelInfo} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
                  <span className={styles.qrLabelTitleRow}>
                    {english ? <><bdi className={styles.qrCodeBadge}>{product.qr_code}</bdi><strong>{product.name}</strong></> : <><strong>{product.name}</strong><bdi className={styles.qrCodeBadge}>{product.qr_code}</bdi></>}
                  </span>
                  <small>{displayQrCurrency(product.price, english)}</small>
                </span>
                <QrCodePreview value={product.qr_code} size={48} className={styles.qrLabelPreview} label={english ? `QR code for ${product.name}` : `رمز QR للصنف ${product.name}`} />
                {!english ? (
                  <LabelQuantityStepper value={Math.max(1, Math.min(1000, Number(labelQuantities[product.id]) || 1))} onChange={(value) => setLabelQuantities((current) => ({ ...current, [product.id]: value }))} label={`ملصقات ${product.name}`} english={english} />
                ) : null}
              </li>
            ))}
          </ul>
          {creatingLabels ? <p role="status">{english ? 'Preparing the print file…' : 'جارٍ تجهيز ملف الطباعة…'}</p> : null}
        </div>
      </Modal>
    </div>
  );
}
