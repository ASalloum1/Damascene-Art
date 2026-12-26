import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Boxes, ClipboardList, Eye, Package, Pencil, Plus, QrCode, Truck } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { QrBatchDialog, QrSelectionBar, QrSingleDialog } from '../../../shared/ProductQrLabels.jsx';
import { useLabelQueue } from '../../../shared/useLabelQueue.js';
import { labelUi } from './StoreQrLabels.jsx';
import ProductRequestQueue from '../../../shared/ProductRequestQueue.jsx';
import ProductRequestReviewDialog from '../../../shared/ProductRequestReviewDialog.jsx';
import RestockLineSummary, { RestockRequestFooter, RestockRequestHead } from '../../../shared/RestockLineSummary.jsx';
import restockStyles from '../../../shared/restockLine.module.css';
import Tabs from '../components/ui/Tabs.jsx';
import ProductIntakeDialog from '../../../shared/ProductIntakeDialog.jsx';
import { draftChanged } from '../../../shared/draftChanged.mjs';
import { openRestocks } from '../../../shared/openRestock.mjs';
import { productFieldErrors } from '../../../shared/productFieldErrors.js';
import { catalogFilters, catalogList, requestFilters } from '../../../shared/productFilters.mjs';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import ProposalGalleryEditor from '../../../shared/ProposalGalleryEditor.jsx';
import ProductGalleryDraftEditor from '../../../shared/ProductGalleryDraftEditor.jsx';
import LiveCardGallery from '../../../shared/LiveCardGallery.jsx';
import DraftMarketingScene from '../../../shared/DraftMarketingScene.jsx';
import { addDraftSceneToImages, directAddGalleryFields, draftGallerySubmission, gallerySceneDraftId, proposalEntriesToImages } from '../../../shared/productGallery.mjs';
import * as productImagesApi from '../api/productImagesApi.js';
import * as sceneMarketingApi from '../api/sceneMarketingApi.js';
import { directAddResultToast } from '../../../shared/sceneSource.mjs';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { CatalogControls, CatalogLoadError } from '../../../shared/CatalogControls.jsx';
import { HubActions } from '../../../shared/ProductsHubChrome.jsx';
import ProductCatalog from './ProductCatalog.jsx';
import ProductDetailsHost from './ProductDetailsHost.jsx';
import { useCatalogRows, useOnlineVisibility } from './productCatalogData.js';
import '../../../shared/approvedRestockTheme.css';
import ProductEditDialog from '../../../shared/ProductEditDialog.jsx';
import LoadFailure from '../../../shared/LoadFailure.jsx';
import ProductLoadFailure from '../../../shared/ProductLoadFailure.jsx';
import styles from './ProductsPage.module.css';
import SearchInput from '../../../shared/ui/SearchInput.jsx';

const StockTransfersPage = lazy(() => import('./StockTransfersPage.jsx'));

const INITIAL_FORM = { name: '', name_en: '', category_id: '', details: '', price: '', quantity: '', max_quantity_per_order: '' };

function displayNumber(value) {
  return toLatinNum(value);
}

function ProductImage({ image, name, className, english }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(image);
  return src && !failed
    ? <img className={className} src={src} alt={name} width={320} height={240} loading="lazy" onError={() => setFailed(true)} />
    : <div className={className} aria-label={`${english ? 'No image for' : 'لا توجد صورة لـ'} ${name}`}><Package size={22} aria-hidden="true" /></div>;
}

export default function ProductsPage({ navigationOptions = {}, embedded = false, onTabChange, onFilterChange, onRequestRefill, onProductAction, productAction = null, onActionEnd }) {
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
  const listFilters = requestFilters(navigationOptions);
  const [requestSort, setRequestSort] = useState('newest');
  const [requestDetailId, setRequestDetailId] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [openedForm, setOpenedForm] = useState(INITIAL_FORM);
  const categories = productsResource.data?.categories ?? [];
  const [gallerySnapshot, setGallerySnapshot] = useState(null);
  const [galleryDraft, setGalleryDraft] = useState(null);
  const galleryLoad = useRef(null);
  useEffect(() => () => galleryLoad.current?.abort(), []);
  const [galleryLoading, setGalleryLoading] = useState(false);
  // Online add (direct-add): the approved #98 draft gallery; sent as `images[]` + `primary_index`.
  const [draftImages, setDraftImages] = useState([]);
  // Branch add/edit windows: the proposal gallery's images (for the scene section) and the
  // add-window scene handed to it by «إضافة إلى المعرض».
  const [proposalImages, setProposalImages] = useState([]);
  const [sceneHandover, setSceneHandover] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [photoRefused, setPhotoRefused] = useState(false);
  const [qrEnabled, setQrEnabled] = useState(true);
  const [singleQrId, setSingleQrId] = useState(null);
  const [qrReviewOpen, setQrReviewOpen] = useState(false);

  const filteredProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
    if (!normalizedSearch) return products;
    return products.filter((product) =>
      `${product.name} ${product.id} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''} ${product.category?.name ?? product.category ?? ''} ${product.category_english_name ?? ''}`
        .toLocaleLowerCase(english ? 'en' : 'ar')
        .includes(normalizedSearch),
    );
  }, [english, products, search]);

  const [handledAction, setHandledAction] = useState(null);
  const onlineStoreName = english ? 'Online Store' : 'المتجر الإلكتروني';
  const { rows: catalogRows, sources: storeSources } = useCatalogRows(productsResource.data, { onlineManager, storeName });
  const filters = catalogFilters(navigationOptions, catalogRows, { publishes: onlineManager });
  const listed = catalogList(catalogRows, filters);
  const requested = useMemo(() => openRestocks(requests), [requests]);
  const visibility = useOnlineVisibility({ english, refresh: productsResource.refresh, sources: storeSources, onError: (message) => showToast({ message, type: 'error' }) });
  // The address names the opened product, so Back closes it and a link opens it (#404).
  const openId = tab === 'catalog' ? navigationOptions.productId ?? null : null;
  const openProduct = (product) => onFilterChange({ product: product.id, productId: undefined });
  const closeProduct = () => onFilterChange({ product: undefined, productId: undefined });
  const detailsProduct = catalogRows.find((product) => product.id === openId) ?? null;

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
  const endAction = useEffectEvent(() => onActionEnd?.());
  const actionOpen = modalOpen || singleQrId !== null;
  useEffect(() => {
    if (handledAction && !actionOpen) endAction();
  }, [handledAction, actionOpen]);

  // The approved row menu: view, print QR, add a batch, refill, request an edit, transfer.
  const productActions = (product) => [
    { label: english ? 'View Product' : 'عرض المنتج', icon: Eye, onClick: () => openProduct(product) },
    { label: english ? 'Print QR Labels' : 'طباعة ملصقات QR', icon: QrCode, disabled: !product.qr_code, onClick: () => openSingleQrModal(product) },
    { label: english ? 'Add Stock' : 'إضافة كمية', icon: Plus, onClick: () => openIntake(product) },
    ...(onRequestRefill ? [{ label: english ? 'Refill Request' : 'طلب تعبئة', icon: Package, onClick: () => onRequestRefill(product.id) }] : []),
    { label: onlineManager ? (english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره') : (english ? 'Request Edit' : 'طلب تعديل'), icon: Pencil, onClick: () => openModification(product) },
    ...(onProductAction ? [{ label: english ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => onProductAction('transfer', product.id) }] : []),
  ];

  const copy = english ? {
    products: 'Products', catalog: 'Catalog', intake: 'Add stock',
    view: 'Product view', table: 'Table view', grid: 'Grid view', newProduct: 'Suggest a product', addStock: 'Add stock to existing product',
    refresh: 'Refresh requests', cards: 'Product cards', locationBalance: <>Balance for <bdi>{storeName}</bdi></>, searchProducts: 'Search products', searchPlaceholder: 'Search by name, details, or product ID',
    category: 'Category', sharedPrice: 'Shared price', stock: 'Location balance', actions: 'Actions', notCategorized: 'Uncategorized', noDetails: 'No product details',
    proposeProduct: 'Suggest a new product', noResults: 'No matching products', noProducts: 'No product cards yet', trySearch: 'Try another search.',
    approveCards: 'Approved cards appear here when added to the catalog.', requestRestock: 'Request restock', requestEdit: 'Request edit', addBatch: 'Add stock',
    findProduct: 'Search for a product', findPlaceholder: 'Search by name, card number, or details', chooseProduct: 'Choose an existing product',
    requestDetails: 'Request details',
    restock: 'Restock',
    requestCount: 'requests', pending: 'Awaiting review', approvedStatus: 'Approved', linked: 'Linked', rejected: 'Rejected', processing: 'In review',
    partiallyFulfilled: 'Partially fulfilled', awaitingPurchase: 'Awaiting purchase', fulfilled: 'Fulfilled', closed: 'Closed',
    transferShortage: 'Shortage reported',
    requestNumber: 'Request', requested: 'Requested', current: 'Current balance', typeAddition: 'Stock addition request', typeModification: 'Shared card edit request',
    currentBalance: 'Current stock', noStockImpact: 'This card change does not affect stock.', effect: 'Stock impact', before: 'Before', after: 'After', reviewer: 'Reviewed by',
    waiting: 'Waiting for the Stores Manager or the Online manager', reason: 'Rejection reason', today: 'Date', piece: 'pcs', update: 'Refresh',
  } : {
    products: 'إدارة المنتجات', catalog: 'المنتجات', intake: 'إضافة البضاعة',
    view: 'طريقة عرض المنتجات', table: 'عرض الجدول', grid: 'عرض الشبكة', newProduct: 'إضافة منتج جديد', addStock: 'إضافة بضاعة لمنتج موجود',
    refresh: 'تحديث الطلبات', cards: 'بطاقات المنتجات', locationBalance: <>الرصيد في <bdi>{storeName}</bdi></>, searchProducts: 'البحث في المنتجات', searchPlaceholder: 'ابحث بالاسم أو المواصفات أو رقم المنتج',
    category: 'التصنيف', sharedPrice: 'السعر المشترك', stock: 'رصيد الموقع', actions: 'الإجراءات', notCategorized: 'غير مصنف', noDetails: 'لا توجد مواصفات مسجلة',
    proposeProduct: 'اقتراح منتج جديد', noResults: 'لا توجد نتائج مطابقة', noProducts: 'لا توجد بطاقات منتجات بعد', trySearch: 'جرّب كلمة بحث أخرى.',
    approveCards: 'تظهر البطاقات المعتمدة هنا عند إضافتها إلى الكتالوج.', requestRestock: 'طلب تعبئة', requestEdit: 'طلب تعديل', addBatch: 'إضافة كمية',
    findProduct: 'البحث عن منتج', findPlaceholder: 'ابحث بالاسم أو رقم البطاقة أو المواصفات', chooseProduct: 'اختر المنتج الموجود',
    requestDetails: 'تفاصيل الطلب',
    restock: 'طلب تعبئة',
    requestCount: 'طلبات', pending: 'بانتظار المراجعة', approvedStatus: 'معتمد', linked: 'تم الربط', rejected: 'مرفوض', processing: 'قيد المراجعة',
    partiallyFulfilled: 'تلبية جزئية', awaitingPurchase: 'بانتظار الشراء', fulfilled: 'تمت التلبية', closed: 'مغلق',
    transferShortage: 'نقص مسجّل',
    requestNumber: 'الطلب', requested: 'الكمية المطلوبة', current: 'الرصيد الحالي', typeAddition: 'طلب إضافة بضاعة', typeModification: 'طلب تعديل البطاقة المشتركة',
    currentBalance: 'رصيد المخزون', noStockImpact: 'تعديل البطاقة لا يغيّر الرصيد.', effect: 'أثر الطلب على الرصيد', before: 'قبل', after: 'بعد', reviewer: 'راجعه',
    waiting: 'بانتظار مراجعة مدير المتاجر أو مدير المتجر الإلكتروني', reason: 'سبب الرفض', today: 'التاريخ', piece: 'قطعة', update: 'تحديث',
  };

  const detailRequest = requests.find((requestItem) => requestItem.id === requestDetailId) ?? null;

  // Every window opens and closes with an empty gallery state (draft, proposal and its saved base).
  function resetImages() {
    galleryLoad.current?.abort();
    setGallerySnapshot(null);
    setGalleryDraft(null);
    setDraftImages([]);
    setProposalImages([]);
    setSceneHandover([]);
  }

  function closeModal() {
    if (submitting) return;
    // Live gallery edits are saved at once; refresh so the catalog shows the current primary.
    if (onlineManager && requestType === 'modification') productsResource.refresh();
    setModalOpen(false);
    setSelectedProduct(null);
    setForm(INITIAL_FORM);
    setGalleryLoading(false);
    resetImages();
    setQrEnabled(true);
    setErrors({});
    setPhotoRefused(false);
  }

  // What was opened from a product goes with it when Back closes the product.
  const closeForms = useEffectEvent(() => {
    closeModal();
    setSingleQrId(null);
  });
  const lastOpen = useRef(openId);
  useEffect(() => {
    if (lastOpen.current && !openId) closeForms();
    lastOpen.current = openId;
  }, [openId]);

  function openIntake(product = null) {
    setKind(product ? 'existing' : 'new');
    setRequestType('addition');
    setSelectedProduct(product);
    setForm(INITIAL_FORM);
    setOpenedForm(INITIAL_FORM);
    setGalleryLoading(false);
    resetImages();
    setQrEnabled(true);
    setErrors({});
    setPhotoRefused(false);
    setModalOpen(true);
  }

  function openModification(product) {
    setKind('existing');
    setRequestType('modification');
    setSelectedProduct(product);
    const opened = {
      name: product.name ?? '',
      name_en: product.name_en ?? '',
      // Branch rows carry the category object; the online list names it and carries category_id.
      category_id: String(product.category?.id ?? product.category_id ?? ''),
      details: product.details ?? '',
      price: String(product.price ?? ''),
      max_quantity_per_order: String(product.max_quantity_per_order ?? ''),
      quantity: '',
    };
    setForm(opened);
    setOpenedForm(opened);
    setGalleryLoading(!onlineManager);
    resetImages();
    setErrors({});
    setPhotoRefused(false);
    setModalOpen(true);
    // The online card edit mounts the live gallery itself; branch edit requests load the saved gallery as their proposal base.
    if (onlineManager) return;
    loadProposalGallery(product.id);
  }

  async function loadProposalGallery(productId) {
    galleryLoad.current?.abort();
    const controller = new AbortController();
    galleryLoad.current = controller;
    setGalleryLoading(true);
    try {
      const result = await request('productImages', productId, controller.signal);
      if (controller.signal.aborted) return;
      setGallerySnapshot({
        fingerprint: result.fingerprint,
        images: (result.images ?? []).map((image) => ({ ...image, product_image_id: image.id })),
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('ProductsPage.loadProposalGallery: gallery load failed', { productId, status: error?.status });
      setGallerySnapshot(null);
    } finally {
      if (!controller.signal.aborted) setGalleryLoading(false);
    }
  }

  function updateField(field, value) {
    setErrors((current) => ({ ...current, [field]: null }));
    setForm((current) => ({ ...current, [field]: value }));
  }

  function changeDraftImages(next) {
    setDraftImages(next);
    if (next.length) setPhotoRefused(false);
  }

  const handleProposalChange = useCallback((submission, images) => {
    if (images?.some((image) => image.reviewChange !== 'removed')) setPhotoRefused(false);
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

  function closeAfterSubmit() {
    setModalOpen(false);
    setSelectedProduct(null);
    setForm(INITIAL_FORM);
    resetImages();
    setQrEnabled(true);
    productsResource.refresh();
    requestsResource.refresh();
  }

  // The gallery editors report only what was changed, so a draft of theirs is unsaved work too.
  const edited = draftImages.length > 0 || galleryDraft !== null || draftChanged(form, openedForm);
  const { closeSaved } = useUnsavedChanges(edited, closeAfterSubmit);

  async function submitRequest(event) {
    event.preventDefault();
    setErrors({});
    setPhotoRefused(false);
    setSubmitting(true);
    const body = new FormData();
    if (!onlineManager) body.append('type', requestType);
    if (selectedProduct) body.append('product_id', String(selectedProduct.id));
    if (requestType === 'addition') body.append('quantity', form.quantity);
    if (requestType === 'addition' && kind === 'new') body.append('qr_enabled', qrEnabled ? '1' : '0');
    // A branch add request suggests its category for review (#326).
    if (!onlineManager && kind === 'new' && form.category_id) body.append('category_id', form.category_id);
    // An edit request suggests one only when it differs from the card's, so an untouched picker never
    // reverts a category changed since; '' suggests «غير مصنف».
    if (!onlineManager && requestType === 'modification' && form.category_id !== String(selectedProduct?.category?.id ?? '')) {
      body.append('category_id', form.category_id);
    }
    if (kind === 'new' || requestType === 'modification') {
      body.append('name', form.name.trim());
      body.append('details', form.details.trim());
      body.append('price', form.price);
      // Online direct-add sends the draft gallery in order with its primary; branch requests send the proposal manifest.
      if (onlineManager) {
        if (kind === 'new') {
          // The picker's empty value is «غير مصنف» (#325).
          if (form.category_id) body.append('category_id', form.category_id);
          body.append('name_en', form.name_en.trim());
          body.append('max_quantity_per_order', form.max_quantity_per_order);
          directAddGalleryFields(draftGallerySubmission(draftImages)).forEach(([key, value]) => body.append(key, value));
        }
      } else if (galleryDraft) {
        body.append('gallery', JSON.stringify(galleryDraft.manifest));
        galleryDraft.files.forEach((file) => body.append('images[]', file));
        const sceneDraftId = gallerySceneDraftId(proposalImages);
        if (sceneDraftId) body.append('scene_draft_id', sceneDraftId);
      }
    }

    try {
      // The Online Manager edits cards directly (#59 comment 7133833478); its photos were saved by the live gallery.
      if (onlineManager && requestType === 'modification') {
        await request('updateCatalogCard', selectedProduct.id, {
          name: form.name.trim(),
          name_en: form.name_en.trim(),
          details: form.details.trim(),
          price: Number(form.price),
          max_quantity_per_order: form.max_quantity_per_order || null,
          // The picker's empty value is «غير مصنف» (#325).
          category_id: form.category_id ? Number(form.category_id) : null,
        });
        showToast({ message: english ? 'The card was updated.' : 'حُدّثت البطاقة', type: 'success' });
        closeSaved();
        return;
      }
      // The Online Manager adds stock to the online store at once (approved prototype: "Add & Approve Now").
      if (onlineManager) {
        const result = await request('directAddProductRequest', body);
        // ADR 0011: the card may exist while its approved scene still awaits publication.
        showToast(directAddResultToast(result, { english, success: { en: 'The quantity was added to the Online store.', ar: 'أُضيفت الكمية مباشرة إلى متجر الأونلاين' } }));
        closeSaved();
        return;
      }
      const result = await request('submitProductRequest', body);
      showToast({ message: english ? `Request ${result.request.number} was sent for review.` : `أُرسل الطلب ${result.request.number} للمراجعة`, type: 'success' });
      closeSaved();
      if (onTabChange) onTabChange(onlineManager ? 'my-requests' : 'requests');
      else setTab('requests');
    } catch (error) {
      console.error('ProductsPage.submitRequest: intake request failed', {
        productId: selectedProduct?.id ?? null,
        status: error?.status,
      });
      const invalid = productFieldErrors(error, english);
      if (['store_id', 'category_id', 'name', 'name_en', 'details', 'price', 'quantity', 'max_quantity_per_order'].some((field) => invalid[field])) {
        setErrors(invalid);
        return invalid;
      }
      showToast({ type: 'error', message: error?.status === 422
        ? (english ? 'Check the required fields and quantity, then submit again.' : 'راجع الحقول المطلوبة والكمية، ثم أعد الإرسال.')
        : (english ? 'Could not send the request. Check the connection and try again.' : 'تعذّر إرسال الطلب. تحقق من الاتصال ثم أعد المحاولة.') });
    } finally {
      setSubmitting(false);
    }
  }

  const queue = useLabelQueue(catalogRows);
  const singleQrProduct = catalogRows.find((product) => product.id === singleQrId && product.qr_code);

  function openSingleQrModal(product) {
    if (product.qr_code) setSingleQrId(product.id);
  }

  const intakeNote = onlineManager
    ? (english ? 'Direct addition to the Online store' : 'إضافة مباشرة إلى المتجر الإلكتروني')
    : (english ? 'Pending review, stock updates after approval' : 'طلب للمراجعة، الرصيد يتغيّر بعد الاعتماد');
  const intakeSubmit = onlineManager
    ? (english ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة')
    : (english ? 'Submit Add Request' : 'إرسال طلب الإضافة');

  return (
    <div className={styles.page} lang={preferences.language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <HubActions>
        {tab === 'catalog' && <CatalogControls Button={Button} english={english} view={view} setView={setView} onAdd={() => openIntake()} />}
      </HubActions>

      {!embedded ? <nav className={styles.tabs} aria-label={english ? 'Product management' : 'إدارة المنتجات'}>
        <button type="button" aria-current={tab === 'catalog' ? 'page' : undefined} onClick={() => setTab('catalog')}><Package size={17} />{english ? 'Products' : 'المنتجات'}</button>
        <button type="button" aria-current={tab === 'intake' ? 'page' : undefined} onClick={() => setTab('intake')}><Boxes size={17} />{english ? 'Add stock' : 'إضافة البضاعة'}</button>
        <button type="button" aria-current={tab === 'requests' ? 'page' : undefined} onClick={() => setTab('requests')}><ClipboardList size={17} />{english ? 'My requests' : 'طلباتي'}<span>{displayNumber(requests.length, english)}</span></button>
        <button type="button" aria-current={tab === 'transfers' ? 'page' : undefined} onClick={() => setTab('transfers')}><Truck size={17} />{english ? 'Stock transfers' : 'تحويلات البضاعة'}</button>
      </nav> : null}

      {tab === 'catalog' ? (
        <section className={styles.section} aria-label={english ? 'Products' : 'المنتجات'} data-approved-theme="">
          {productsResource.error && <CatalogLoadError error={productsResource.error} english={english} retry={productsResource.refresh} />}
          {productsResource.isLoading && !productsResource.data ? <div className={styles.loading} role="status">{english ? 'Loading product cards…' : 'جارٍ تحميل بطاقات المنتجات…'}</div> : productsResource.error && !productsResource.data ? null : (
          <ProductCatalog
            english={english}
            products={catalogRows}
            listed={listed}
            openId={openId}
            requested={requested}
            stockHead={onlineManager ? (english ? 'Available' : 'المتاح') : undefined}
            view={view}
            filters={filters}
            onFilterChange={onFilterChange}
            selectedQrIds={queue.ids}
            onToggleQr={queue.toggle}
            actions={productActions}
            onOpenDetails={openProduct}
            publication={onlineManager ? { sources: storeSources, busyKey: visibility.savingKey, onToggleStore: visibility.toggleStore, onMoveStore: visibility.moveStore, onToggleProduct: visibility.toggleProduct } : null}
            emptyState={<EmptyState icon={Package} title={english ? 'No data' : 'لا توجد بيانات'} description={english ? 'No results match the current search or filters.' : 'لا توجد نتائج تطابق معايير البحث أو التصفية.'} />}
            selectionBar={queue.items.length ? <QrSelectionBar Button={Button} count={queue.items.length} english={english} onReview={() => setQrReviewOpen(true)} onClear={queue.clear} /> : null}
          />
          )}
        </section>
      ) : tab === 'intake' ? (
        <section className={styles.section} aria-labelledby="intake-heading">
          <div className={styles.sectionHeader}>
            <div><h2 id="intake-heading">{english ? 'Choose an existing product' : 'اختر المنتج الموجود'}</h2><p>{english ? <>Choose a product card to add stock to <bdi>{storeName}</bdi>.</> : <>اختر بطاقة المنتج لإضافة كمية إلى <bdi>{storeName}</bdi>.</>}</p></div>
            <div className={styles.search}>
              <SearchInput lang={english ? 'en' : 'ar'} label={english ? 'Search products' : 'البحث عن منتج'} placeholder={english ? 'Search by name, card number, or details' : 'ابحث بالاسم أو رقم البطاقة أو المواصفات'} value={search} onChange={setSearch} />
            </div>
            <Button icon={Plus} onClick={() => openIntake()}>{english ? 'Suggest a new product' : 'اقتراح منتج جديد'}</Button>
            {embedded ? <Button variant="outline" onClick={() => setTab('catalog')}>{english ? 'Back to products' : 'رجوع للمنتجات'}</Button> : null}
          </div>
          {productsResource.error ? <CatalogLoadError error={productsResource.error} english={english} retry={productsResource.refresh} /> : null}
          {productsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading product cards…' : 'جارٍ تحميل بطاقات المنتجات…'}</div> : null}
          {!productsResource.isLoading && !productsResource.error && !filteredProducts.length ? <EmptyState icon={Boxes} title={english ? 'No matching products' : 'لا توجد منتجات مطابقة'} description={english ? 'Try another search or suggest a product.' : 'جرّب كلمة بحث أخرى أو اقترح منتجًا جديدًا.'} actionLabel={english ? 'Suggest a new product' : 'اقتراح منتج جديد'} onAction={() => openIntake()} /> : null}
          {!productsResource.isLoading && filteredProducts.length > 0 ? <div className={styles.grid}>{filteredProducts.map((product) => (
            <button type="button" className={styles.intakeCard} key={product.id} onClick={() => openIntake(product)} aria-label={english ? `Add stock for ${product.name}` : `إضافة كمية ${product.name}`}>
              <ProductImage image={product.image} name={product.name} className={styles.cardImage} english={english} />
              <span className={styles.intakeCardBody}><strong><bdi>{product.name}</bdi></strong><small>#{displayNumber(product.id, english)} · <bdi>{product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</bdi></small><span>{english ? <>Stock at <bdi>{storeName}</bdi>:</> : <>رصيد <bdi>{storeName}</bdi>:</>} {displayNumber(product.stock ?? 0, english)} {english ? 'units' : 'قطعة'}</span><span><bdi dir="ltr">{formatCurrency(product.price)}</bdi> · {english ? 'Add stock' : 'إضافة كمية'}</span></span>
            </button>
          ))}</div> : null}
        </section>
      ) : tab === 'transfers' ? (
        <Suspense fallback={(
          <div className={styles.loading} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} role="status">
            {english ? 'Loading transfers…' : 'جارٍ تحميل التحويلات…'}
          </div>
        )}>
          <StockTransfersPage navigationOptions={navigationOptions} />
        </Suspense>
      ) : (
        <div>
          {requestsResource.error ? <ProductLoadFailure title={english ? 'Could not load your requests' : 'تعذّر تحميل طلباتك'} compact={Boolean(requestsResource.data)} error={requestsResource.error} onRetry={requestsResource.refresh} english={english} /> : null}
          {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests…' : 'جارٍ تحميل الطلبات…'}</div> : null}
          {requestsResource.data ? <ProductRequestQueue
            readOnly
            requests={requests}
            lang={english ? 'en' : 'ar'}
            typeFilter={listFilters.type}
            statusFilter={listFilters.status}
            onFilterChange={onFilterChange}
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

      {/* A form opened from the product stands in its place, and closing the form comes back to it. */}
      {detailsProduct && !modalOpen && !singleQrProduct ? (
        <ProductDetailsHost
          product={detailsProduct}
          list={listed}
          onSelect={openProduct}
          requested={requested.get(detailsProduct.id)}
          english={english}
          onlineManager={onlineManager}
          visibility={visibility}
          actions={productActions(detailsProduct).slice(1)}
          onClose={closeProduct}
        />
      ) : null}

      {modalOpen && requestType === 'addition' && (
        <ProductIntakeDialog
          Tabs={Tabs} withEnglishName={onlineManager}
          ui={labelUi} english={english} theme={preferences.theme}
          selected={selectedProduct} imageSrc={selectedProduct && resolveImageUrl(selectedProduct.image)}
          draft={form} errors={errors} edited={edited} change={updateField} onClose={closeModal} onSubmit={submitRequest} busy={submitting}
          footerNote={intakeNote} submitLabel={intakeSubmit} location={onlineManager ? onlineStoreName : storeName}
          qrEnabled={qrEnabled} setQrEnabled={setQrEnabled} branch={!onlineManager}
          categories={categories}
          missingPhoto={!selectedProduct && (onlineManager
            ? draftGallerySubmission(draftImages).files.length === 0
            : !galleryDraft?.manifest.entries.some((entry) => !entry.removed))}
          onMissingPhoto={() => setPhotoRefused(true)}
        >
          {onlineManager ? (
            <ProductGalleryDraftEditor required refused={photoRefused} images={draftImages} onChange={changeDraftImages} busy={submitting} productName={form.name} />
          ) : (
            <ProposalGalleryEditor key="new-product-gallery" required refused={photoRefused} heading={english ? 'Product Photos' : 'صور المنتج'}
              productName={form.name} baseFingerprint={null} baseRevision={0} initialEntries={[]}
              onChange={handleProposalChange} appendImages={sceneHandover} />
          )}
          <DraftMarketingScene images={onlineManager ? draftImages : branchGalleryImages} onAddScene={addDraftScene}
            api={sceneMarketingApi} english={english} busy={submitting} />
        </ProductIntakeDialog>
      )}
      {modalOpen && requestType === 'modification' && selectedProduct && (
        <ProductEditDialog
          Tabs={Tabs} withEnglishName={onlineManager}
          ui={labelUi} english={english} theme={preferences.theme} branch={!onlineManager}
          selected={selectedProduct}
          draft={form} errors={errors} edited={edited} change={updateField} onClose={closeModal} onSubmit={submitRequest}
          busy={submitting} disabled={!onlineManager && !gallerySnapshot}
          includesScene={Boolean(gallerySceneDraftId(proposalImages))}
          categories={categories}
        >
          {onlineManager ? (
            <LiveCardGallery
              key={selectedProduct.id} productId={selectedProduct.id} productName={form.name || selectedProduct.name}
              imagesApi={productImagesApi} sceneApi={sceneMarketingApi} english={english} notify={showToast}
            />
          ) : (
            <>
              {galleryLoading ? (
                <p role="status">{english ? 'Loading current gallery…' : 'جارٍ تحميل المعرض الحالي…'}</p>
              ) : gallerySnapshot ? (
                <ProposalGalleryEditor
                  key={selectedProduct.id} heading={english ? 'Proposed Product Photos' : 'صور المنتج المقترحة'}
                  productName={form.name || selectedProduct.name} baseFingerprint={gallerySnapshot.fingerprint}
                  baseRevision={0} initialEntries={gallerySnapshot.images} onChange={handleProposalChange} appendImages={sceneHandover}
                />
              ) : (
                <LoadFailure inPanel compact title={english ? 'Could not load the current product gallery' : 'تعذّر تحميل معرض المنتج الحالي'} onRetry={() => loadProposalGallery(selectedProduct.id)} />
              )}
              <DraftMarketingScene images={branchGalleryImages} onAddScene={addDraftScene}
                api={sceneMarketingApi} english={english} busy={submitting} />
            </>
          )}
        </ProductEditDialog>
      )}
      {singleQrProduct ? <QrSingleDialog location={filters.location} ui={labelUi} theme={preferences.theme} key={singleQrProduct.id} product={singleQrProduct} english={english} onClose={() => setSingleQrId(null)} /> : null}
      {qrReviewOpen ? <QrBatchDialog ui={labelUi} theme={preferences.theme} queue={queue} english={english} onClose={() => setQrReviewOpen(false)} /> : null}
    </div>
  );
}
