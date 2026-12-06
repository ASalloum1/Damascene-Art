import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpDown, Boxes, ClipboardList, ExternalLink, Eye, FileDown, Grid2X2, List, Minus, Package, Pencil, Plus, Printer, QrCode, RefreshCw, Search, Store, Truck, X } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { countWords } from '../../../shared/countWords.mjs';
import ProductRequestQueue from '../../../shared/ProductRequestQueue.jsx';
import ProductRequestReviewDialog from '../../../shared/ProductRequestReviewDialog.jsx';
import RestockLineSummary, { RestockRequestFooter, RestockRequestHead } from '../../../shared/RestockLineSummary.jsx';
import restockStyles from '../../../shared/restockLine.module.css';
import QrCodePreview from '../components/products/QrCodePreview.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import ProposalGalleryEditor from '../../../shared/ProposalGalleryEditor.jsx';
import ProductGalleryDraftEditor from '../../../shared/ProductGalleryDraftEditor.jsx';
import ProductGalleryEditor from '../../../shared/ProductGalleryEditor.jsx';
import MarketingSceneSection from '../../../shared/MarketingSceneSection.jsx';
import DraftMarketingScene from '../../../shared/DraftMarketingScene.jsx';
import { addDraftSceneToImages, directAddGalleryFields, draftGallerySubmission, gallerySceneDraftId, proposalEntriesToImages } from '../../../shared/productGallery.mjs';
import * as productImagesApi from '../api/productImagesApi.js';
import * as sceneMarketingApi from '../api/sceneMarketingApi.js';
import { fetchSceneThemes, generateMarketingScene, saveMarketingScene } from '../api/sceneMarketingApi.js';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { HubActions } from '../../../shared/ProductsHubChrome.jsx';
import ProductCatalog from './ProductCatalog.jsx';
import ProductDetailsHost from './ProductDetailsHost.jsx';
import { useCatalogRows, useOnlineVisibility } from './productCatalogData.js';
import '../../../shared/approvedRestockTheme.css';
import intakeFrame from '../../../shared/productIntake.module.css';
import styles from './ProductsPage.module.css';

const StockTransfersPage = lazy(() => import('./StockTransfersPage.jsx'));

const INITIAL_FORM = { name: '', details: '', price: '', quantity: '' };
const QR_PREVIEW_CODE = 'QR-DA-XXX';
const INITIAL_SCENE = { sourceId: null, image: '', draftId: null, generating: false, added: false, error: '' };

function westernNumber(value) {
  return String(value).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

// Saved image URLs may name the backend origin; read them through the same-origin proxy path.
function sameOriginImagePath(url) {
  const parsed = new URL(url, window.location.href);
  return /^\/(storage|api)\//.test(parsed.pathname) ? `${parsed.pathname}${parsed.search}` : parsed.href;
}

function displayNumber(value) {
  return toLatinNum(value);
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

export default function ProductsPage({ navigationOptions = {}, embedded = false, onTabChange, onRequestRefill, productAction = null }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const { storeName, user } = useAuth();
  const onlineManager = user?.role === 'online-manager';
  const { request } = useStoreManager();
  const productsResource = useStoreResource('products');
  const requestsResource = useStoreResource(onlineManager ? 'myProductRequests' : 'productRequests');
  const products = useMemo(() => (productsResource.data?.products ?? []).map((product) => ({
    ...product,
    stock: product.stock ?? product.own_stock ?? 0,
  })), [productsResource.data]);
  const requests = useMemo(() => requestsResource.data?.requests ?? [], [requestsResource.data]);

  const [tab, setTab] = useState(() => ['transfers', 'requests'].includes(navigationOptions.tab) ? navigationOptions.tab : 'catalog');
  useEffect(() => {
    if (navigationOptions.tab === 'transfers' || navigationOptions.tab === 'requests') setTab(navigationOptions.tab);
  }, [navigationOptions.tab]);
  const [view, setView] = useState('table');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [kind, setKind] = useState('existing');
  const [requestType, setRequestType] = useState('addition');
  const [requestFilter, setRequestFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [requestSort, setRequestSort] = useState('newest');
  const [requestDetailId, setRequestDetailId] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [gallerySnapshot, setGallerySnapshot] = useState(null);
  const [galleryDraft, setGalleryDraft] = useState(null);
  const [galleryLoading, setGalleryLoading] = useState(false);
  // Online add (direct-add): the approved #98 draft gallery; sent as `images[]` + `primary_index`.
  const [draftImages, setDraftImages] = useState([]);
  // Online «تعديل البطاقة»: the live gallery saves at once; the scene section reads the same images.
  const [liveImages, setLiveImages] = useState([]);
  const [galleryReloadKey, setGalleryReloadKey] = useState(0);
  // Branch add/edit windows: the proposal gallery's images (for the scene section) and the
  // add-window scene handed to it by «إضافة إلى المعرض».
  const [proposalImages, setProposalImages] = useState([]);
  const [sceneHandover, setSceneHandover] = useState([]);
  const [scene, setScene] = useState(INITIAL_SCENE);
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

  const filteredProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
    if (!normalizedSearch) return products;
    return products.filter((product) =>
      `${product.name} ${product.id} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''} ${product.category?.name ?? product.category ?? ''}`
        .toLocaleLowerCase(english ? 'en' : 'ar')
        .includes(normalizedSearch),
    );
  }, [english, products, search]);

  const [detailsId, setDetailsId] = useState(null);
  const [handledAction, setHandledAction] = useState(null);
  const onlineStoreName = english ? 'Online Store' : 'المتجر الإلكتروني';
  const { rows: catalogRows, sources: storeSources } = useCatalogRows(productsResource.data, { onlineManager, storeName });
  const visibility = useOnlineVisibility({ english, refresh: productsResource.refresh, sources: storeSources });
  const detailsProduct = catalogRows.find((product) => product.id === detailsId) ?? null;

  // An action chosen in the inventory tab's details window runs here once the catalog has loaded.
  const pendingProduct = productAction && productAction !== handledAction ? products.find((product) => product.id === productAction.id) : null;
  useEffect(() => {
    if (!pendingProduct) return;
    setHandledAction(productAction);
    if (productAction.action === 'print') openSingleQrModal(pendingProduct);
    else if (productAction.action === 'batch') openIntake(pendingProduct);
    else if (productAction.action === 'edit') openModification(pendingProduct);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per navigation intent
  }, [pendingProduct]);

  // The approved row menu: view, print QR, add a batch, refill, request an edit, transfer.
  const productActions = (product) => [
    { label: english ? 'View Product' : 'عرض الصنف', icon: Eye, onClick: () => setDetailsId(product.id) },
    { label: english ? 'Print QR Labels' : 'طباعة ملصقات QR', icon: QrCode, disabled: !product.qr_code, onClick: () => openSingleQrModal(product) },
    { label: english ? 'Add Batch' : 'إضافة دفعة', icon: Plus, onClick: () => openIntake(product) },
    ...(onRequestRefill ? [{ label: english ? 'Refill Request' : 'طلب تعبئة', icon: Package, onClick: () => onRequestRefill(product.id) }] : []),
    { label: onlineManager ? (english ? 'Edit Card' : 'تعديل البطاقة') : (english ? 'Request Edit' : 'طلب تعديل'), icon: Pencil, onClick: () => openModification(product) },
    ...(onTabChange ? [{ label: english ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => onTabChange('transfers') }] : []),
  ];

  const copy = english ? {
    products: 'Products', catalog: 'Catalog', intake: 'Add stock',
    view: 'Product view', table: 'Table view', grid: 'Grid view', newProduct: 'Suggest a product', addStock: 'Add stock to existing product',
    refresh: 'Refresh requests', cards: 'Product cards', locationBalance: `Balance for ${storeName}`, searchProducts: 'Search products', searchPlaceholder: 'Search by name, details, or product ID',
    category: 'Category', sharedPrice: 'Shared price', stock: 'Location balance', actions: 'Actions', notCategorized: 'Uncategorized', noDetails: 'No product details',
    proposeProduct: 'Suggest a new product', noResults: 'No matching products', noProducts: 'No product cards yet', trySearch: 'Try another search.',
    approveCards: 'Approved cards appear here when added to the catalog.', requestRestock: 'Request restock', requestEdit: 'Request edit', addBatch: 'Add a batch',
    findProduct: 'Search for a product', findPlaceholder: 'Search by name, card number, or details', chooseProduct: 'Choose an existing product',
    requestDetails: 'Request details',
    restock: 'Restock',
    requestCount: 'requests', pending: 'Awaiting review', approvedStatus: 'Approved', linked: 'Linked', rejected: 'Rejected', processing: 'In review',
    partiallyFulfilled: 'Partially fulfilled', awaitingPurchase: 'Awaiting purchase', fulfilled: 'Fulfilled', closed: 'Closed',
    transferShortage: 'Shortage reported',
    requestNumber: 'Request', requested: 'Requested', current: 'Current balance', typeAddition: 'Stock addition request', typeModification: 'Shared card edit request',
    currentBalance: 'Current stock', noStockImpact: 'This card change does not affect stock.', effect: 'Stock impact', before: 'Before', after: 'After', reviewer: 'Reviewed by',
    waiting: 'Waiting for the Stores Manager or Online Manager', reason: 'Rejection reason', today: 'Date', piece: 'pcs', update: 'Refresh',
  } : {
    products: 'إدارة المنتجات', catalog: 'المنتجات', intake: 'إضافة البضاعة',
    view: 'طريقة عرض المنتجات', table: 'عرض الجدول', grid: 'عرض الشبكة', newProduct: 'إضافة صنف جديد', addStock: 'إضافة بضاعة لصنف موجود',
    refresh: 'تحديث الطلبات', cards: 'بطاقات الأصناف', locationBalance: `الرصيد في ${storeName}`, searchProducts: 'البحث في المنتجات', searchPlaceholder: 'ابحث بالاسم أو المواصفات أو رقم الصنف',
    category: 'التصنيف', sharedPrice: 'السعر المشترك', stock: 'رصيد الموقع', actions: 'الإجراءات', notCategorized: 'غير مصنف', noDetails: 'لا توجد مواصفات مسجلة',
    proposeProduct: 'اقتراح صنف جديد', noResults: 'لا توجد نتائج مطابقة', noProducts: 'لا توجد بطاقات أصناف بعد', trySearch: 'جرّب كلمة بحث أخرى.',
    approveCards: 'تظهر البطاقات المعتمدة هنا عند إضافتها إلى الكتالوج.', requestRestock: 'طلب تعبئة', requestEdit: 'طلب تعديل', addBatch: 'إضافة دفعة',
    findProduct: 'البحث عن صنف', findPlaceholder: 'ابحث بالاسم أو رقم البطاقة أو المواصفات', chooseProduct: 'اختر الصنف الموجود',
    requestDetails: 'تفاصيل الطلب',
    restock: 'طلب تعبئة',
    requestCount: 'طلبات', pending: 'بانتظار المراجعة', approvedStatus: 'معتمد', linked: 'تم الربط', rejected: 'مرفوض', processing: 'قيد المراجعة',
    partiallyFulfilled: 'تلبية جزئية', awaitingPurchase: 'بانتظار الشراء', fulfilled: 'تمت التلبية', closed: 'مغلق',
    transferShortage: 'نقص مسجّل',
    requestNumber: 'الطلب', requested: 'الكمية المطلوبة', current: 'الرصيد الحالي', typeAddition: 'طلب إضافة بضاعة', typeModification: 'طلب تعديل البطاقة المشتركة',
    currentBalance: 'رصيد المخزون', noStockImpact: 'تعديل البطاقة لا يغيّر الرصيد.', effect: 'أثر الطلب على الرصيد', before: 'قبل', after: 'بعد', reviewer: 'راجعه',
    waiting: 'بانتظار مراجعة مدير المتاجر أو مدير الأونلاين', reason: 'سبب الرفض', today: 'التاريخ', piece: 'قطعة', update: 'تحديث',
  };

  const detailRequest = requests.find((requestItem) => requestItem.id === requestDetailId) ?? null;

  function resetImages() {
    setDraftImages([]);
    setLiveImages([]);
    setProposalImages([]);
    setSceneHandover([]);
    setScene(INITIAL_SCENE);
  }

  function closeModal() {
    if (submitting) return;
    // Live gallery edits are saved at once; refresh so the catalog shows the current primary.
    if (onlineManager && requestType === 'modification') productsResource.refresh();
    setModalOpen(false);
    setSelectedProduct(null);
    setForm(INITIAL_FORM);
    setGallerySnapshot(null);
    setGalleryDraft(null);
    setGalleryLoading(false);
    resetImages();
    setQrEnabled(true);
    setActionError('');
  }

  function openIntake(product = null) {
    setKind(product ? 'existing' : 'new');
    setRequestType('addition');
    setSelectedProduct(product);
    setForm(INITIAL_FORM);
    setGallerySnapshot(null);
    setGalleryDraft(null);
    setGalleryLoading(false);
    resetImages();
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
    setGallerySnapshot(null);
    setGalleryDraft(null);
    setGalleryLoading(!onlineManager);
    resetImages();
    setActionError('');
    setModalOpen(true);
    // The online card edit mounts the live gallery itself; branch edit requests load the saved gallery as their proposal base.
    if (onlineManager) return;
    request('productImages', product.id)
      .then((result) => setGallerySnapshot({
        fingerprint: result.fingerprint,
        images: (result.images ?? []).map((image) => ({ ...image, product_image_id: image.id })),
      }))
      .catch((error) => {
        console.error('ProductsPage.openModification: gallery load failed', { productId: product.id, status: error?.status });
        setGallerySnapshot(null);
        setActionError(english ? 'Could not load the current product gallery. Close and reopen the request.' : 'تعذّر تحميل معرض الصنف الحالي. أغلق الطلب ثم افتحه مجددًا.');
      })
      .finally(() => setGalleryLoading(false));
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  const handleLiveImages = useCallback((images) => setLiveImages(images), []);
  const handleDraftImages = useCallback((images) => setDraftImages(images), []);
  const handleProposalChange = useCallback((submission, images) => {
    setGalleryDraft(submission);
    setProposalImages(images ?? []);
  }, []);

  // Until the first edit the proposal editor has not reported its images; start from the saved gallery.
  const branchGalleryImages = useMemo(
    () => (galleryDraft ? proposalImages : proposalEntriesToImages(gallerySnapshot?.images ?? [])),
    [galleryDraft, proposalImages, gallerySnapshot],
  );

  // «مشهد تسويقي» in add windows (#131): an explicit «إضافة إلى المعرض» appends the scene last,
  // never as the primary, and it counts toward 5. Online add appends to its draft gallery; branch
  // windows hand it to the proposal gallery.
  function addDraftScene(sceneImage) {
    if (onlineManager) {
      const result = addDraftSceneToImages(draftImages, sceneImage);
      if (result.added) setDraftImages(result.nextImages);
      return result;
    }
    const result = addDraftSceneToImages(branchGalleryImages, sceneImage);
    if (result.added) setSceneHandover([sceneImage]);
    return result;
  }

  // «مشهد تسويقي» in the online card edit: generate from the chosen saved photo, then add it to
  // the gallery only on the explicit «إضافة إلى المعرض» click (it never becomes primary).
  async function generateScene(sourceImage) {
    if (!selectedProduct) return;
    const productId = selectedProduct.id;
    setScene((current) => ({ ...current, generating: true, error: '', image: '', draftId: null, added: false }));
    try {
      const [{ themes }, sourceFile] = await Promise.all([
        fetchSceneThemes(),
        fetch(sameOriginImagePath(sourceImage.url)).then((response) => {
          if (!response.ok) throw new Error(`Source photo request failed with status ${response.status}`);
          return response.blob();
        }).then((blob) => new File([blob], `scene-source-${productId}.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: blob.type || 'image/png' })),
      ]);
      // The approved section has no theme picker; the first configured theme is used.
      const themeId = themes[0]?.id;
      if (!themeId) throw new Error('No scene theme is configured.');
      const result = await generateMarketingScene({ imageFile: sourceFile, themeId, productId });
      setScene((current) => ({ ...current, generating: false, image: result.image_url, draftId: result.id }));
    } catch (error) {
      console.error('ProductsPage.generateScene: scene generation failed', { productId, status: error?.status, message: error?.message });
      setScene((current) => ({ ...current, generating: false, error: english ? 'Could not generate the scene. Try again.' : 'تعذّر توليد المشهد. حاول مجدداً.' }));
    }
  }

  async function addSceneToLiveGallery() {
    if (!scene.draftId || !selectedProduct) return;
    setScene((current) => ({ ...current, generating: true, error: '' }));
    try {
      await saveMarketingScene(scene.draftId);
      setScene((current) => ({ ...current, generating: false, added: true }));
      setGalleryReloadKey((value) => value + 1);
    } catch (error) {
      console.error('ProductsPage.addSceneToLiveGallery: scene save failed', { productId: selectedProduct.id, status: error?.status });
      setScene((current) => ({
        ...current,
        generating: false,
        error: error?.status === 422
          ? (english ? 'The gallery is full. Delete a photo, then add the scene again.' : 'المعرض مكتمل. احذف صورة ثم أضف المشهد مجدداً.')
          : (english ? 'Could not add the scene to the gallery. Try again.' : 'تعذّر إضافة المشهد إلى المعرض. حاول مجدداً.'),
      }));
    }
  }

  function closeAfterSubmit() {
    setModalOpen(false);
    setSelectedProduct(null);
    setForm(INITIAL_FORM);
    setGallerySnapshot(null);
    setGalleryDraft(null);
    resetImages();
    setQrEnabled(true);
    productsResource.refresh();
    requestsResource.refresh();
  }

  async function submitRequest(event) {
    event.preventDefault();
    setActionError('');
    setSubmitting(true);
    const body = new FormData();
    if (!onlineManager) body.append('type', requestType);
    if (selectedProduct) body.append('product_id', String(selectedProduct.id));
    if (requestType === 'addition') body.append('quantity', form.quantity);
    if (requestType === 'addition' && kind === 'new') body.append('qr_enabled', qrEnabled ? '1' : '0');
    if (kind === 'new' || requestType === 'modification') {
      body.append('name', form.name.trim());
      body.append('details', form.details.trim());
      body.append('price', form.price);
      // Online direct-add sends the draft gallery in order with its primary; branch requests send the proposal manifest.
      if (onlineManager) {
        if (kind === 'new') {
          directAddGalleryFields(draftGallerySubmission(draftImages)).forEach(([key, value]) => body.append(key, value));
        }
      } else if (galleryDraft) {
        body.append('gallery', JSON.stringify(galleryDraft.manifest));
        galleryDraft.files.forEach((file) => body.append('images[]', file));
        const sceneDraftId = gallerySceneDraftId(proposalImages);
        if (sceneDraftId) body.append('scene_draft_id', sceneDraftId);
      }
    }

    const missingPhoto = onlineManager
      ? kind === 'new' && requestType === 'addition' && draftGallerySubmission(draftImages).files.length === 0
      : kind === 'new' && requestType === 'addition' && !galleryDraft?.manifest.entries.some((entry) => !entry.removed);
    if (missingPhoto) {
      setActionError(english ? 'Add at least one active product image.' : 'أضف صورة نشطة واحدة على الأقل للصنف.');
      setSubmitting(false);
      return;
    }

    try {
      // The Online Manager edits cards directly (#59 comment 7133833478); its photos were saved by the live gallery.
      if (onlineManager && requestType === 'modification') {
        await request('updateCatalogCard', selectedProduct.id, { name: form.name.trim(), details: form.details.trim(), price: Number(form.price) });
        showToast({ message: english ? 'The card was updated.' : 'حُدّثت البطاقة', type: 'success' });
        closeAfterSubmit();
        return;
      }
      // The Online Manager adds stock to the online store at once (approved prototype: "Add & Approve Now").
      if (onlineManager) {
        const result = await request('directAddProductRequest', body);
        // ADR 0011: the card exists, but its approved scene still awaits publication.
        if (result?.request?.scene_publication_pending) {
          showToast({ message: english ? 'The product was added, but its marketing scene could not be published yet. Add it again from «Edit Card».' : 'أُضيف الصنف، لكن تعذّر نشر المشهد التسويقي بعد. أضفه مجدداً من «تعديل البطاقة».', type: 'warning' });
        } else {
          showToast({ message: english ? 'The quantity was added to the Online store.' : 'أُضيفت الكمية مباشرة إلى متجر الأونلاين', type: 'success' });
        }
        closeAfterSubmit();
        return;
      }
      const result = await request('submitProductRequest', body);
      showToast({ message: english ? `Request ${result.request.number} was sent for review.` : `أُرسل الطلب ${result.request.number} للمراجعة`, type: 'success' });
      setModalOpen(false);
      setSelectedProduct(null);
      setForm(INITIAL_FORM);
      setGallerySnapshot(null);
      setGalleryDraft(null);
      resetImages();
      setQrEnabled(true);
      productsResource.refresh();
      requestsResource.refresh();
      if (onTabChange) onTabChange(onlineManager ? 'my-requests' : 'requests');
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
        frame.className = styles.printFrame;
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
    ? (onlineManager ? (english ? 'Edit product card' : 'تعديل بطاقة الصنف') : (english ? 'Request product card change' : 'طلب تعديل بطاقة الصنف'))
    : kind === 'new' ? (english ? 'Add New Product' : 'إضافة صنف جديد') : (english ? 'Add Batch to Existing Product' : 'إضافة دفعة لصنف موجود');
  const intakeNote = requestType === 'modification'
    ? onlineManager ? (english ? 'Changes apply to the shared card at once.' : 'يُطبّق التعديل على البطاقة المشتركة فوراً.') : (english ? 'The shared product card changes after approval.' : 'تتغير البطاقة المشتركة بعد الاعتماد.')
    : onlineManager
      ? (english ? 'Direct addition to the Online store' : 'إضافة مباشرة إلى المتجر الإلكتروني')
      : (english ? 'Pending review; stock updates after approval' : 'طلب للمراجعة، الرصيد يتغيّر بعد الاعتماد');
  const intakeSubmit = requestType === 'modification'
    ? onlineManager ? (english ? 'Save Changes' : 'حفظ التغييرات') : (english ? 'Send change request' : 'إرسال طلب التعديل')
    : onlineManager ? (english ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة') : (english ? 'Submit Add Request' : 'إرسال طلب الإضافة');
  const selectedLabelCount = selectedQrProducts.reduce((count, product) => count + Math.max(1, Math.min(1000, Number(labelQuantities[product.id]) || 1)), 0);

  return (
    <div className={styles.page} lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <HubActions>
        {tab === 'catalog' ? (
          <>
            <div className={styles.viewToggle} role="group" aria-label={english ? 'Product view' : 'طريقة عرض المنتجات'}>
              <button type="button" aria-label={english ? 'Table view' : 'عرض الجدول'} aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={18} /></button>
              <button type="button" aria-label={english ? 'Grid view' : 'عرض الشبكة'} aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={18} /></button>
            </div>
            <Button icon={Plus} onClick={() => openIntake()}>{english ? 'Add Product' : 'إضافة منتج'}</Button>
          </>
        ) : null}
      </HubActions>

      {!embedded ? <nav className={styles.tabs} aria-label={english ? 'Product management' : 'إدارة المنتجات'}>
        <button type="button" aria-current={tab === 'catalog' ? 'page' : undefined} onClick={() => setTab('catalog')}><Package size={17} />{english ? 'Products' : 'المنتجات'}</button>
        <button type="button" aria-current={tab === 'intake' ? 'page' : undefined} onClick={() => setTab('intake')}><Boxes size={17} />{english ? 'Add stock' : 'إضافة البضاعة'}</button>
        <button type="button" aria-current={tab === 'requests' ? 'page' : undefined} onClick={() => setTab('requests')}><ClipboardList size={17} />{english ? 'My requests' : 'طلباتي'}<span>{displayNumber(requests.length, english)}</span></button>
        <button type="button" aria-current={tab === 'transfers' ? 'page' : undefined} onClick={() => setTab('transfers')}><Truck size={17} />{english ? 'Stock transfers' : 'تحويلات البضاعة'}</button>
      </nav> : null}

      {tab === 'catalog' ? (
        <section className={styles.section} aria-label={english ? 'Products' : 'المنتجات'}>
          {productsResource.error ? <p className={styles.error} role="alert">{english ? 'Could not load products. Refresh the page or check the connection.' : 'تعذّر تحميل المنتجات. حدّث الصفحة أو تحقق من الاتصال.'}</p> : null}
          {visibility.error ? <p className={styles.error} role="alert">{visibility.error}</p> : null}
          {productsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading product cards...' : 'جاري تحميل بطاقات الأصناف...'}</div> : (
          <ProductCatalog
            english={english}
            products={catalogRows}
            view={view}
            selectedQrIds={selectedQrIds}
            onToggleQr={toggleQrSelection}
            actions={productActions}
            onOpenDetails={(product) => setDetailsId(product.id)}
            publication={onlineManager ? { sources: storeSources, busyKey: visibility.savingKey, onToggleStore: visibility.toggleStore, onMoveStore: visibility.moveStore, onToggleProduct: visibility.toggleProduct } : null}
            emptyState={<EmptyState icon={Boxes} title={products.length ? (english ? 'No matching results' : 'لا توجد نتائج مطابقة') : (english ? 'No product cards yet' : 'لا توجد بطاقات أصناف بعد')} description={products.length ? (english ? 'Try another search.' : 'جرّب كلمة بحث أخرى.') : (english ? 'Approved cards appear here after they are added to the catalog.' : 'تظهر البطاقات المعتمدة هنا عند إضافتها إلى الكتالوج.')} />}
            selectionBar={selectedQrProducts.length ? (
            <div className={styles.qrSelectionBar} role="region" aria-label={english ? 'QR label selection' : 'تحديد ملصقات QR'}>
              <span className={styles.qrSelectionSummary}><QrCode size={17} aria-hidden="true" /><span>{english ? `${countWords('product', selectedQrProducts.length, 'en')} selected for QR labels` : `محدّد ${countWords('product', selectedQrProducts.length)} لطباعة ملصقات QR`}</span></span>
              <div className={styles.qrSelectionActions}>
                <Button size="sm" icon={Printer} onClick={openQrModal}>
                  {english ? `Review & Print (${westernNumber(selectedQrProducts.length)})` : `مراجعة وطباعة (${westernNumber(selectedQrProducts.length)})`}
                </Button>
                <button type="button" className={styles.clearQrSelection} aria-label={english ? 'Clear selection' : 'إلغاء تحديد الكل'} title={english ? 'Clear all selected products' : 'إلغاء تحديد جميع الأصناف'} onClick={() => setSelectedQrIds([])}><X size={16} aria-hidden="true" /></button>
              </div>
            </div>
            ) : null}
          />
          )}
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
          <StockTransfersPage navigationOptions={navigationOptions} />
        </Suspense>
      ) : (
        <div>
          {requestsResource.error ? <p className={styles.error} role="alert">{english ? 'Requests could not be loaded. Refresh and try again.' : 'تعذّر تحميل الطلبات. حدّث القائمة ثم أعد المحاولة.'}</p> : null}
          {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
          {!requestsResource.isLoading ? <ProductRequestQueue
            readOnly
            requests={requests}
            lang={english ? 'en' : 'ar'}
            typeFilter={requestFilter}
            onTypeFilterChange={setRequestFilter}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            sortBy={requestSort}
            onSortByChange={setRequestSort}
            openRequest={(requestItem) => setRequestDetailId(requestItem.id)}
            imageFor={resolveImageUrl}
            fallbackStoreName={storeName}
          /> : null}
        </div>
      )}

      {detailRequest && detailRequest.type !== 'restock' ? <ProductRequestReviewDialog
        key={detailRequest.id}
        Modal={Modal}
        item={{ ...detailRequest, store: detailRequest.store || { id: 0, name: detailRequest.requester?.store?.name || storeName } }}
        readOnly
        english={english}
        theme={preferences.theme}
        imageFor={resolveImageUrl}
        onClose={() => setRequestDetailId(null)}
        galleryReview
      /> : null}

      <Modal
        isOpen={detailRequest?.type === 'restock'}
        onClose={() => setRequestDetailId(null)}
        title={`${copy.requestDetails} ${detailRequest?.number || ''}`}
        size="xl"
        theme={preferences.theme}
        dir={english ? 'ltr' : 'rtl'}
        variant="approved-restock"
        closeLabel={english ? 'Close' : 'إغلاق'}
        footer={<RestockRequestFooter english={english} onBack={() => setRequestDetailId(null)} />}
      >
        {detailRequest?.type === 'restock' ? (
          <div className={restockStyles.review} dir={english ? 'ltr' : 'rtl'}>
            <RestockRequestHead request={detailRequest} english={english} />
            <div className={restockStyles.restockLines}>
              {detailRequest.lines?.map((line) => <RestockLineSummary key={line.id} line={line} english={english} imageSrc={resolveImageUrl(line.product?.image)} />)}
            </div>
          </div>
        ) : null}
      </Modal>

      {detailsProduct ? (
        <ProductDetailsHost
          product={detailsProduct}
          english={english}
          onlineManager={onlineManager}
          visibility={visibility}
          actions={productActions(detailsProduct).slice(1)}
          onClose={() => setDetailsId(null)}
        />
      ) : null}

      <Modal isOpen={modalOpen} onClose={closeModal} title={modalTitle} size="lg" variant="approved-restock" theme={preferences.theme} closeLabel={english ? 'Close' : 'إغلاق'} closeOnBackdrop={!submitting} footer={(
        <div className={styles.modalFooter}>
          <span>{intakeNote}</span>
          <div><Button type="submit" form="intake-form" icon={english ? ArrowRight : ArrowLeft} iconPosition="end" loading={submitting}>{intakeSubmit}</Button></div>
        </div>
      )}>
        <form id="intake-form" className={`${styles.form} ${intakeFrame.intakeWindow}`} onSubmit={submitRequest}>
          {selectedProduct ? <div className={styles.selectedProduct}><ProductImage image={selectedProduct.image} name={selectedProduct.name} className={styles.selectedImage} english={english} /><div><strong>{selectedProduct.name}</strong><p>{selectedProduct.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p><span>{displayCurrency(selectedProduct.price, true) /* 0–9 digits in both languages, as the reference window */}</span></div></div> : null}
          {kind === 'new' || requestType === 'modification' ? <>
            {/* #131: the approved #98 gallery replaces #130's temporary photo card in every add and edit window. */}
            {onlineManager && kind === 'new' ? <>
              <ProductGalleryDraftEditor required images={draftImages} onChange={handleDraftImages} busy={submitting} productName={form.name} />
              <DraftMarketingScene images={draftImages} onAddScene={addDraftScene} api={sceneMarketingApi} english={english} busy={submitting} />
            </> : null}
            {onlineManager && requestType === 'modification' && selectedProduct ? <>
              <ProductGalleryEditor
                productId={selectedProduct.id}
                api={productImagesApi}
                onChange={handleLiveImages}
                reloadKey={galleryReloadKey}
                title={english ? 'Manage Product Photos' : 'إدارة صور المنتج'}
                productName={form.name || selectedProduct.name}
              />
              <MarketingSceneSection
                english={english}
                images={liveImages}
                sourceImageId={scene.sourceId}
                onSourceImageIdChange={(id) => setScene((current) => ({ ...current, sourceId: id }))}
                sceneImage={scene.image}
                generating={scene.generating}
                error={scene.error}
                sceneAdded={scene.added}
                onGenerate={generateScene}
                onAddSceneToGallery={addSceneToLiveGallery}
              />
            </> : null}
            {!onlineManager && kind === 'new' ? <ProposalGalleryEditor key="new-product-gallery" required heading={english ? 'Product Photos' : 'صور المنتج'} productName={form.name} baseFingerprint={null} baseRevision={0} initialEntries={[]} onChange={handleProposalChange} appendImages={sceneHandover} /> : null}
            {!onlineManager && kind === 'new' ? <DraftMarketingScene images={branchGalleryImages} onAddScene={addDraftScene} api={sceneMarketingApi} english={english} busy={submitting} /> : null}
            {!onlineManager && requestType === 'modification' ? (galleryLoading ? <p role="status">{english ? 'Loading current gallery…' : 'جارٍ تحميل المعرض الحالي…'}</p> : gallerySnapshot ? <ProposalGalleryEditor key={`product-gallery-${selectedProduct?.id}`} heading={english ? 'Proposed Product Photos' : 'صور المنتج المقترحة'} productName={form.name || selectedProduct?.name} baseFingerprint={gallerySnapshot.fingerprint} baseRevision={0} initialEntries={gallerySnapshot.images} onChange={handleProposalChange} appendImages={sceneHandover} /> : null) : null}
            {!onlineManager && requestType === 'modification' && gallerySnapshot ? <DraftMarketingScene images={branchGalleryImages} onAddScene={addDraftScene} api={sceneMarketingApi} english={english} busy={submitting} /> : null}
            <label className={styles.field}>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={form.name} onChange={(event) => updateField('name', event.target.value)} /></label>
            <label className={styles.field}>{english ? 'Material and details' : 'المادة والمواصفات'}<textarea required maxLength={10000} rows={3} value={form.details} onChange={(event) => updateField('details', event.target.value)} /></label>
            <label className={styles.field}>{onlineManager && requestType === 'modification' ? (english ? 'Price' : 'السعر') : (english ? 'Suggested price' : 'السعر المقترح')}<input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => updateField('price', event.target.value)} /></label>
          </> : null}
          {requestType === 'addition' ? (
            <div className={styles.intakeFields}>
              <label className={styles.field}>{english ? 'Incoming quantity' : 'الكمية الواردة'}<input required type="number" min="1" step="1" inputMode="numeric" value={form.quantity} onChange={(event) => updateField('quantity', event.target.value)} /></label>
              <label className={styles.field}>{english ? 'Stock Location' : 'موقع الكمية'}<input readOnly value={onlineManager ? onlineStoreName : storeName} /></label>
            </div>
          ) : null}
          {/* Approved add window (#86): the optional shared QR card, a preview for a new card or the card's own code for a batch. */}
          {requestType === 'addition' ? (
            <section className={styles.qrOptionCard} aria-labelledby="product-qr-heading" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
              <div className={styles.qrOptionHeader}>
                <div className={styles.qrOptionTitle}><QrCode size={19} aria-hidden="true" /><div><h3 id="product-qr-heading">{english ? 'Shared Product QR Code (Optional)' : 'رمز QR مشترك للصنف (اختياري)'}</h3><small>{english ? 'One code is shared across all units for POS scanning and label printing.' : 'رمز واحد مشترك بين كل وحدات الصنف لمسح البيع الحضوري وطباعة الملصقات.'}</small></div></div>
                {kind === 'new'
                  ? <button type="button" className={styles.qrOptionToggle} aria-pressed={qrEnabled} onClick={() => setQrEnabled((enabled) => !enabled)}>{qrEnabled ? (english ? 'Enabled' : 'مفعّل') : (english ? 'Enable QR' : 'تفعيل QR')}</button>
                  : <span className={styles.qrOptionToggle} aria-pressed={Boolean(selectedProduct?.qr_code)}>{selectedProduct?.qr_code ? (english ? 'Enabled' : 'مفعّل') : (english ? 'Not enabled' : 'غير مفعّل')}</span>}
              </div>
              {(kind === 'new' ? qrEnabled : selectedProduct?.qr_code) ? (
                <div className={styles.qrOptionPreview}>
                  <QrCodePreview value={kind === 'new' ? QR_PREVIEW_CODE : selectedProduct.qr_code} size={68} className={styles.qrPreviewImage} label={english ? 'QR label example' : 'مثال رمز QR للملصق'} />
                  <bdi className={styles.qrCodeBadgeLarge}>{kind === 'new' ? QR_PREVIEW_CODE : selectedProduct.qr_code}</bdi>
                </div>
              ) : null}
            </section>
          ) : null}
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
