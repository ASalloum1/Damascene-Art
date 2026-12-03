import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Boxes, Check, ClipboardList, Grid2X2, ImagePlus, List, Package, Pencil, Plus, RefreshCw, Search, Truck } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import ProposalGalleryEditor from '../../../shared/ProposalGalleryEditor.jsx';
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

function statusVariant(status) {
  if (status === 'pending') return 'warning';
  if (status === 'rejected') return 'danger';
  return 'success';
}

function ProductImage({ image, name, className }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(image);
  return src && !failed
    ? <img className={className} src={src} alt={name} onError={() => setFailed(true)} />
    : <div className={className} aria-label={`لا توجد صورة لـ ${name}`}><Package size={22} aria-hidden="true" /></div>;
}

export default function ProductsPage({ navigationOptions = {} }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const { storeName } = useAuth();
  const { request } = useStoreManager();
  const productsResource = useStoreResource('products');
  const requestsResource = useStoreResource('productRequests');
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const requests = useMemo(() => requestsResource.data?.requests ?? [], [requestsResource.data]);

  const [tab, setTab] = useState(() => navigationOptions.tab === 'transfers' ? 'transfers' : 'catalog');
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
  const [gallerySnapshot, setGallerySnapshot] = useState(null);
  const [galleryDraft, setGalleryDraft] = useState(null);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sceneBusyId, setSceneBusyId] = useState(null);
  const [actionError, setActionError] = useState('');

  const filteredProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ar');
    if (!normalizedSearch) return products;
    return products.filter((product) =>
      `${product.name} ${product.id} ${product.details ?? ''} ${product.category?.name ?? ''}`
        .toLocaleLowerCase('ar')
        .includes(normalizedSearch),
    );
  }, [products, search]);

  function closeModal() {
    if (submitting) return;
    setModalOpen(false);
    setSelectedProduct(null);
    setForm(INITIAL_FORM);
    setGallerySnapshot(null);
    setGalleryDraft(null);
    setGalleryLoading(false);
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
    setGalleryLoading(true);
    setActionError('');
    setModalOpen(true);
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

  async function submitRequest(event) {
    event.preventDefault();
    setActionError('');
    setSubmitting(true);
    const body = new FormData();
    body.append('type', requestType);
    if (selectedProduct) body.append('product_id', String(selectedProduct.id));
    if (requestType === 'addition') body.append('quantity', form.quantity);
    if (kind === 'new' || requestType === 'modification') {
      body.append('name', form.name.trim());
      body.append('details', form.details.trim());
      body.append('price', form.price);
      if (galleryDraft) {
        body.append('gallery', JSON.stringify(galleryDraft.manifest));
        galleryDraft.files.forEach((file) => body.append('images[]', file));
      }
    }

    if (kind === 'new' && requestType === 'addition' && !galleryDraft?.manifest.entries.some((entry) => !entry.removed)) {
      setActionError(english ? 'Add at least one active product image.' : 'أضف صورة نشطة واحدة على الأقل للصنف.');
      setSubmitting(false);
      return;
    }

    try {
      const result = await request('submitProductRequest', body);
      showToast({ message: `أُرسل الطلب ${result.request.number} للمراجعة`, type: 'success' });
      setModalOpen(false);
      setSelectedProduct(null);
      setForm(INITIAL_FORM);
      setGallerySnapshot(null);
      setGalleryDraft(null);
      productsResource.refresh();
      requestsResource.refresh();
      setTab('requests');
    } catch (error) {
      console.error('ProductsPage.submitRequest: intake request failed', {
        productId: selectedProduct?.id ?? null,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422 ? 'راجع الحقول المطلوبة والكمية، ثم أعد الإرسال.' : 'تعذّر إرسال الطلب. تحقق من الاتصال ثم أعد المحاولة.');
    } finally {
      setSubmitting(false);
    }
  }

  async function generateRequestScene(requestItem) {
    setSceneBusyId(requestItem.id);
    try {
      await request('generateProductRequestScene', requestItem.id, { theme_id: 'damascus' });
      showToast({ message: english ? 'Marketing scene generated.' : 'تم إنشاء المشهد التسويقي.', type: 'success' });
      requestsResource.refresh();
    } catch (error) {
      console.error('ProductsPage.generateRequestScene: generation failed', { requestId: requestItem.id, status: error?.status });
      showToast({ message: error?.status === 422 ? (english ? 'Add a product image before generating a scene.' : 'أضف صورة للصنف قبل إنشاء المشهد.') : (english ? 'Could not generate the scene. Try again.' : 'تعذّر إنشاء المشهد. حاول مجددًا.'), type: 'error' });
    } finally {
      setSceneBusyId(null);
    }
  }

  async function addRequestSceneToGallery(requestItem) {
    setSceneBusyId(requestItem.id);
    try {
      await request('addProductRequestSceneToGallery', requestItem.id);
      showToast({ message: english ? 'Scene added to the proposed gallery.' : 'أُضيف المشهد إلى المعرض المقترح.', type: 'success' });
      requestsResource.refresh();
    } catch (error) {
      console.error('ProductsPage.addRequestSceneToGallery: gallery update failed', { requestId: requestItem.id, status: error?.status });
      showToast({ message: error?.status === 422 ? (english ? 'There is no room in this gallery. Remove an image first.' : 'لا توجد مساحة في المعرض. احذف صورة أولًا.') : (english ? 'Could not add the scene. Refresh and try again.' : 'تعذّر إضافة المشهد. حدّث القائمة وحاول مجددًا.'), type: 'error' });
    } finally {
      setSceneBusyId(null);
    }
  }

  const modalTitle = requestType === 'modification'
    ? 'طلب تعديل بطاقة الصنف'
    : kind === 'new' ? 'اقتراح صنف جديد' : 'إضافة بضاعة واردة';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <Package size={25} aria-hidden="true" />
          <div>
            <h1>إدارة المنتجات</h1>
            <p>بطاقات مشتركة ورصيد مستقل لهذا الموقع.</p>
          </div>
        </div>
        {tab === 'catalog' ? (
          <div className={styles.headerActions}>
            <div className={styles.viewToggle} role="group" aria-label="طريقة عرض المنتجات">
              <button type="button" aria-label="عرض الجدول" aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={18} /></button>
              <button type="button" aria-label="عرض الشبكة" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={18} /></button>
            </div>
            <Button icon={Plus} onClick={() => openIntake()}>إضافة صنف جديد</Button>
            <Button variant="outline" icon={Boxes} onClick={() => setTab('intake')}>إضافة بضاعة لصنف موجود</Button>
          </div>
        ) : tab === 'requests' ? (
          <Button variant="outline" icon={RefreshCw} onClick={requestsResource.refresh} disabled={requestsResource.isLoading}>تحديث الطلبات</Button>
        ) : null}
      </header>

      <nav className={styles.tabs} aria-label="إدارة المنتجات">
        <button type="button" aria-current={tab === 'catalog' ? 'page' : undefined} onClick={() => setTab('catalog')}><Package size={17} />المنتجات</button>
        <button type="button" aria-current={tab === 'intake' ? 'page' : undefined} onClick={() => setTab('intake')}><Boxes size={17} />إضافة البضاعة</button>
        <button type="button" aria-current={tab === 'requests' ? 'page' : undefined} onClick={() => setTab('requests')}><ClipboardList size={17} />طلباتي<span>{toArabicNum(requests.length)}</span></button>
        <button type="button" aria-current={tab === 'transfers' ? 'page' : undefined} onClick={() => setTab('transfers')}><Truck size={17} />تحويلات البضاعة</button>
      </nav>

      {tab === 'catalog' ? (
        <section className={styles.section} aria-labelledby="catalog-heading">
          <div className={styles.sectionHeader}>
            <div><h2 id="catalog-heading">بطاقات الأصناف</h2><p>الرصيد المعروض يخص {storeName} فقط.</p></div>
            <label className={styles.search}>
              <Search size={17} aria-hidden="true" />
              <span className={styles.visuallyHidden}>البحث في المنتجات</span>
              <input aria-label="البحث في المنتجات" placeholder="ابحث بالاسم أو المواصفات" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
          </div>

          {productsResource.error ? <p className={styles.error} role="alert">تعذّر تحميل المنتجات. حدّث الصفحة أو تحقق من الاتصال.</p> : null}
          {productsResource.isLoading ? <div className={styles.loading} role="status">جاري تحميل بطاقات الأصناف...</div> : null}
          {!productsResource.isLoading && !productsResource.error && filteredProducts.length === 0 ? (
            <EmptyState icon={Boxes} title={products.length ? 'لا توجد نتائج مطابقة' : 'لا توجد بطاقات أصناف بعد'} description={products.length ? 'جرّب كلمة بحث أخرى.' : 'تظهر البطاقات المعتمدة هنا عند إضافتها إلى الكتالوج.'} actionLabel="اقتراح صنف جديد" onAction={() => openIntake()} />
          ) : null}

          {!productsResource.isLoading && filteredProducts.length > 0 && view === 'table' ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th scope="col">الصنف</th><th scope="col">التصنيف</th><th scope="col">السعر المشترك</th><th scope="col">رصيد الموقع</th><th scope="col">الإجراءات</th></tr></thead>
                <tbody>{filteredProducts.map((product) => (
                  <tr key={product.id}>
                    <td><div className={styles.productCell}><ProductImage image={product.image} name={product.name} className={styles.thumb} /><span><strong>{product.name}</strong><small>{product.details || 'لا توجد مواصفات مسجلة'}</small></span></div></td>
                    <td>{product.category?.name || 'غير مصنف'}</td>
                    <td>{formatCurrency(product.price)}</td>
                    <td><bdi>{toArabicNum(product.stock ?? 0)}</bdi> قطعة</td>
                    <td><div className={styles.rowActions}><Button size="sm" variant="outline" icon={Plus} onClick={() => openIntake(product)}>إضافة بضاعة</Button><Button size="sm" variant="ghost" icon={Pencil} onClick={() => openModification(product)}>طلب تعديل</Button></div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : null}

          {!productsResource.isLoading && filteredProducts.length > 0 && view === 'grid' ? (
            <div className={styles.grid}>{filteredProducts.map((product) => (
              <article className={styles.productCard} key={product.id}>
                <ProductImage image={product.image} name={product.name} className={styles.cardImage} />
                <div className={styles.cardBody}>
                  <div className={styles.cardHeading}><h3>{product.name}</h3><Badge text={product.category?.name || 'غير مصنف'} variant="gold" size="sm" /></div>
                  <p>{product.details || 'لا توجد مواصفات مسجلة'}</p>
                  <div className={styles.cardFacts}><strong>{formatCurrency(product.price)}</strong><span>رصيد الموقع: <bdi>{toArabicNum(product.stock ?? 0)}</bdi></span></div>
                  <div className={styles.rowActions}><Button size="sm" variant="outline" icon={Plus} onClick={() => openIntake(product)}>إضافة بضاعة</Button><Button size="sm" variant="ghost" icon={Pencil} onClick={() => openModification(product)}>طلب تعديل</Button></div>
                </div>
              </article>
            ))}</div>
          ) : null}
        </section>
      ) : tab === 'intake' ? (
        <section className={styles.section} aria-labelledby="intake-heading">
          <div className={styles.sectionHeader}>
            <div><h2 id="intake-heading">اختر الصنف الموجود</h2><p>اختر بطاقة الصنف لإضافة دفعة إلى {storeName}.</p></div>
            <label className={styles.search}>
              <Search size={17} aria-hidden="true" />
              <span className={styles.visuallyHidden}>البحث عن صنف</span>
              <input aria-label="البحث عن صنف" placeholder="ابحث بالاسم أو رقم البطاقة أو المواصفات" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <Button icon={Plus} onClick={() => openIntake()}>اقتراح صنف جديد</Button>
          </div>
          {productsResource.error ? <p className={styles.error} role="alert">تعذّر تحميل المنتجات. حدّث الصفحة أو تحقق من الاتصال.</p> : null}
          {productsResource.isLoading ? <div className={styles.loading} role="status">جاري تحميل بطاقات الأصناف...</div> : null}
          {!productsResource.isLoading && !productsResource.error && !filteredProducts.length ? <EmptyState icon={Boxes} title="لا توجد أصناف مطابقة" description="جرّب كلمة بحث أخرى أو اقترح صنفًا جديدًا." actionLabel="اقتراح صنف جديد" onAction={() => openIntake()} /> : null}
          {!productsResource.isLoading && filteredProducts.length > 0 ? <div className={styles.grid}>{filteredProducts.map((product) => (
            <button type="button" className={styles.intakeCard} key={product.id} onClick={() => openIntake(product)} aria-label={`إضافة دفعة ${product.name}`}>
              <ProductImage image={product.image} name={product.name} className={styles.cardImage} />
              <span className={styles.intakeCardBody}><strong>{product.name}</strong><small>#{product.id} · {product.details || 'لا توجد مواصفات مسجلة'}</small><span>رصيد {storeName}: {toArabicNum(product.stock ?? 0)} قطعة</span><span>{formatCurrency(product.price)} · إضافة دفعة</span></span>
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
          <div className={styles.sectionHeader}><div><h2 id="requests-heading">طلبات هذا الموقع</h2><p>تُضاف الكمية بعد اعتماد المراجع فقط.</p></div></div>
          {requestsResource.error ? <p className={styles.error} role="alert">تعذّر تحميل الطلبات. حدّث القائمة ثم أعد المحاولة.</p> : null}
          {requestsResource.isLoading ? <div className={styles.loading} role="status">جاري تحميل الطلبات...</div> : null}
          {!requestsResource.isLoading && requests.length === 0 ? <EmptyState icon={ClipboardList} title="لا توجد طلبات" description="سيظهر هنا كل طلب إضافة أو تعديل أرسلته." /> : null}
          {!requestsResource.isLoading && requests.length > 0 ? <div className={styles.requestList}>{requests.map((requestItem) => (
            <article className={styles.requestRow} key={requestItem.id}>
              <ProductImage image={requestItem.proposal?.image || requestItem.product?.image} name={requestItem.proposal?.name || requestItem.product?.name || 'صنف'} className={styles.requestImage} />
              <div className={styles.requestInfo}>
                <div className={styles.requestTitle}><h3>{requestItem.proposal?.name || requestItem.product?.name || requestItem.resolved_product?.name || 'بطاقة صنف'}</h3><Badge text={STATUS_LABELS[requestItem.status] || requestItem.status} variant={statusVariant(requestItem.status)} /></div>
                <p>{requestItem.number} · {requestItem.type === 'modification' ? 'طلب تعديل بطاقة' : `كمية واردة: ${toArabicNum(requestItem.quantity)}`}</p>
                {requestItem.reviewer ? <p>حسمه {requestItem.reviewer.name}{requestItem.decision === 'link' ? ` بالربط إلى ${requestItem.resolved_product?.name || 'بطاقة قائمة'}` : ''}</p> : <p>بانتظار مراجعة مدير المتاجر أو مدير الأونلاين</p>}
                {requestItem.rejection_reason ? <p className={styles.rejection}>سبب الرفض: {requestItem.rejection_reason}</p> : null}
                {requestItem.status === 'pending' ? (
                  <div className={styles.sceneActions}>
                    {!requestItem.proposal?.marketing_scene?.preview_url ? (
                      <Button size="sm" variant="outline" icon={ImagePlus} loading={sceneBusyId === requestItem.id} disabled={sceneBusyId !== null} onClick={() => generateRequestScene(requestItem)}>{english ? 'Generate marketing scene' : 'إنشاء مشهد تسويقي'}</Button>
                    ) : <>
                      <img className={styles.sceneThumb} src={resolveImageUrl(requestItem.proposal.marketing_scene.preview_url)} alt={english ? 'Marketing scene proposal' : 'المشهد التسويقي المقترح'} />
                      {!requestItem.proposal?.gallery?.entries?.some((entry) => entry.draft_image_id && entry.source === 'marketing_scene') ? (
                        <Button size="sm" variant="outline" icon={ImagePlus} loading={sceneBusyId === requestItem.id} disabled={sceneBusyId !== null} onClick={() => addRequestSceneToGallery(requestItem)}>{english ? 'Add scene to gallery' : 'إضافة المشهد إلى المعرض'}</Button>
                      ) : <span className={styles.sceneAdded}>{english ? 'Included in proposed gallery' : 'موجود في المعرض المقترح'}</span>}
                    </>}
                  </div>
                ) : null}
              </div>
              <span className={styles.date}>{requestItem.created_at ? new Intl.DateTimeFormat('ar-SY', { dateStyle: 'medium' }).format(new Date(requestItem.created_at)) : ''}</span>
            </article>
          ))}</div> : null}
        </section>
      )}

      <Modal isOpen={modalOpen} onClose={closeModal} title={modalTitle} size="lg" closeOnBackdrop={!submitting} footer={(
        <div className={styles.modalFooter}>
          <span>{requestType === 'modification' ? 'تتغير البطاقة المشتركة بعد الاعتماد.' : `الموقع: ${storeName}. يتغير الرصيد بعد الاعتماد.`}</span>
          <div><Button variant="ghost" onClick={closeModal} disabled={submitting}>إلغاء</Button><Button type="submit" form="intake-form" icon={Check} loading={submitting}>{requestType === 'modification' ? 'إرسال طلب التعديل' : 'إرسال للمراجعة'}</Button></div>
        </div>
      )}>
        <form id="intake-form" className={styles.form} onSubmit={submitRequest}>
          {selectedProduct ? <div className={styles.selectedProduct}><ProductImage image={selectedProduct.image} name={selectedProduct.name} className={styles.selectedImage} /><div><strong>{selectedProduct.name}</strong><p>{selectedProduct.details || 'لا توجد مواصفات مسجلة'}</p><span>{formatCurrency(selectedProduct.price)}</span></div></div> : null}
          {kind === 'new' || requestType === 'modification' ? <>
            <label className={styles.field}>اسم الصنف<input required maxLength={255} value={form.name} onChange={(event) => updateField('name', event.target.value)} /></label>
            <label className={styles.field}>المادة والمواصفات<textarea required maxLength={10000} rows={3} value={form.details} onChange={(event) => updateField('details', event.target.value)} /></label>
            <label className={styles.field}>السعر المقترح<input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => updateField('price', event.target.value)} /></label>
            {kind === 'new' ? <ProposalGalleryEditor key="new-product-gallery" required baseFingerprint={null} baseRevision={0} initialEntries={[]} onChange={setGalleryDraft} /> : null}
            {requestType === 'modification' ? (galleryLoading ? <p role="status">{english ? 'Loading current gallery…' : 'جارٍ تحميل المعرض الحالي…'}</p> : gallerySnapshot ? <ProposalGalleryEditor key={`product-gallery-${selectedProduct?.id}`} baseFingerprint={gallerySnapshot.fingerprint} baseRevision={0} initialEntries={gallerySnapshot.images} onChange={setGalleryDraft} /> : null) : null}
          </> : null}
          {requestType === 'addition' ? <label className={styles.field}>الكمية الواردة<input required type="number" min="1" step="1" inputMode="numeric" value={form.quantity} onChange={(event) => updateField('quantity', event.target.value)} /></label> : null}
          <label className={styles.field}>موقع الكمية<input readOnly value={storeName} /></label>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
