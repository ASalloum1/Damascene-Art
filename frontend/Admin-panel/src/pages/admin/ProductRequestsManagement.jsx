import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, ClipboardList, ImagePlus, Package, Plus, RefreshCw, XCircle } from 'lucide-react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import ProposalGalleryEditor from '../../../../shared/ProposalGalleryEditor.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import {
  describeApiError,
  directAddProductRequest,
  fetchProductRequestLocations,
  fetchProductRequestLinkPreview,
  fetchProductRequests,
  fetchProducts,
  reviewProductRequest,
  addProductRequestSceneToGallery,
} from '../../api/adminApi.js';
import { formatCurrency, toArabicNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './ProductRequestsManagement.module.css';

const INITIAL_DIRECT = { store_id: '', product_id: '', name: '', details: '', price: '', quantity: '' };
const STATUS_LABELS = { pending: 'بانتظار المراجعة', approved: 'تم الاعتماد', linked: 'تم الربط', rejected: 'مرفوض' };

function statusVariant(status) {
  if (status === 'pending') return 'warning';
  if (status === 'rejected') return 'danger';
  return 'success';
}

export default function ProductRequestsManagementPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [section, setSection] = useState('addition');
  const [drafts, setDrafts] = useState({});
  const [galleryDrafts, setGalleryDrafts] = useState({});
  const [sceneApprovals, setSceneApprovals] = useState({});
  const [linkTargets, setLinkTargets] = useState({});
  const [linkPreviews, setLinkPreviews] = useState({});
  const previewSequence = useRef({});
  const [rejectTargets, setRejectTargets] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [directOpen, setDirectOpen] = useState(false);
  const [directMode, setDirectMode] = useState('existing');
  const [directForm, setDirectForm] = useState(INITIAL_DIRECT);
  const [directImage, setDirectImage] = useState(null);
  const [directBusy, setDirectBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setIsLoading(true);
    Promise.all([fetchProductRequests(options), fetchProducts(options), fetchProductRequestLocations(options)])
      .then(([requestData, productData, locationData]) => {
        setRequests(requestData?.requests ?? []);
        setProducts(productData?.products ?? []);
        setLocations(locationData?.locations ?? []);
        setLoadError('');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ProductRequestsManagementPage.load: reviewer data failed', { status: error?.status, message: error?.message });
        setLoadError(describeApiError(error, 'تعذّر تحميل طلبات المنتجات'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const visibleRequests = useMemo(() => requests.filter((item) => item.type === section), [requests, section]);
  const pendingRequestCounts = useMemo(() => {
    const counts = { addition: 0, modification: 0 };
    for (const item of requests) {
      if (item.status === 'pending' && counts[item.type] !== undefined) counts[item.type] += 1;
    }
    return counts;
  }, [requests]);

  function draftFor(item) {
    return drafts[item.id] || {
      name: item.proposal?.name || item.product?.name || '',
      details: item.proposal?.details || item.product?.details || '',
      price: String(item.proposal?.price ?? item.product?.price ?? ''),
    };
  }

  function updateDraft(item, field, value) {
    setDrafts((current) => ({ ...current, [item.id]: { ...draftFor(item), [field]: value } }));
  }

  const updateGalleryDraft = useCallback((requestId, value) => {
    setGalleryDrafts((current) => ({ ...current, [requestId]: value }));
  }, []);

  async function selectLink(item, productId) {
    setLinkTargets((current) => ({ ...current, [item.id]: productId }));
    const sequence = (previewSequence.current[item.id] || 0) + 1;
    previewSequence.current[item.id] = sequence;
    setLinkPreviews((current) => ({ ...current, [item.id]: productId ? { loading: true } : null }));
    if (!productId) return;
    try {
      const result = await fetchProductRequestLinkPreview(item.id, productId);
      if (previewSequence.current[item.id] === sequence) {
        setLinkPreviews((current) => ({ ...current, [item.id]: result.preview }));
      }
    } catch (error) {
      console.error('ProductRequestsManagementPage.selectLink: preview failed', { requestId: item.id, productId, status: error?.status });
      if (previewSequence.current[item.id] === sequence) {
        setLinkPreviews((current) => ({ ...current, [item.id]: { error: true } }));
      }
    }
  }

  async function decide(item, decision) {
    setBusyId(item.id);
    setActionError('');
    const payload = { decision };
    payload.approve_scene = Boolean(sceneApprovals[item.id]);
    if (decision === 'link') payload.linked_product_id = Number(linkTargets[item.id]);
    if (decision === 'reject') payload.rejection_reason = rejectTargets[item.id]?.trim();
    if (decision === 'edit' || item.type === 'modification' || (item.type === 'addition' && !item.product)) {
      const draft = draftFor(item);
      payload.name = draft.name.trim();
      payload.details = draft.details.trim();
      payload.price = Number(draft.price);
    }
    let body = payload;
    const galleryDraft = galleryDrafts[item.id];
    if (['approve', 'edit'].includes(decision) && galleryDraft) {
      body = new FormData();
      Object.entries(payload).forEach(([key, value]) => body.append(key, String(value)));
      body.append('gallery', JSON.stringify(galleryDraft.manifest));
      galleryDraft.files.forEach((file) => body.append('images[]', file));
    }
    try {
      await reviewProductRequest(item.id, body);
      showToast({ message: decision === 'reject' ? 'رُفض الطلب مع حفظ السبب' : 'حُسم الطلب وسُجّل أثره مرة واحدة', type: 'success' });
      setGalleryDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; });
      reload();
    } catch (error) {
      console.error('ProductRequestsManagementPage.decide: review failed', { requestId: item.id, decision, status: error?.status, message: error?.message });
      setActionError(error?.status === 422 ? 'راجع السعر أو سبب الرفض أو البطاقة المختارة.' : describeApiError(error, 'تعذّر حفظ القرار'));
    } finally {
      setBusyId(null);
    }
  }

  async function retryScenePublication(item) {
    setBusyId(item.id);
    setActionError('');
    const payload = { decision: item.decision, approve_scene: true };
    if (item.decision === 'link') payload.linked_product_id = item.resolved_product?.id;

    try {
      const result = await reviewProductRequest(item.id, payload);
      const stillPending = result?.request?.proposal?.gallery_publication?.status === 'approved_pending_publication';
      showToast({
        message: stillPending ? 'تم اعتماد المنتج، لكن تعذّر نشر المشهد. أعد المحاولة عند عودة التخزين.' : 'اكتمل نشر المشهد التسويقي.',
        type: stillPending ? 'warning' : 'success',
      });
      reload();
    } catch (error) {
      console.error('ProductRequestsManagementPage.retryScenePublication: retry failed', {
        requestId: item.id,
        status: error?.status,
      });
      setActionError('تعذّر إكمال نشر المشهد. بقيت صورته محفوظة للمحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  }

  async function addSceneToGallery(item) {
    setBusyId(item.id);
    setActionError('');
    try {
      await addProductRequestSceneToGallery(item.id);
      showToast({ message: english ? 'Scene added to the proposed gallery.' : 'أُضيف المشهد إلى المعرض المقترح.', type: 'success' });
      reload();
      setGalleryDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; });
    } catch (error) {
      console.error('ProductRequestsManagementPage.addSceneToGallery: gallery update failed', { requestId: item.id, status: error?.status });
      setActionError(error?.status === 422 ? (english ? 'There is no room in the gallery. Remove an image first.' : 'لا توجد مساحة في المعرض. احذف صورة أولًا.') : describeApiError(error, english ? 'Could not add the scene. Refresh and try again.' : 'تعذّر إضافة المشهد. حدّث القائمة وحاول مجددًا.'));
    } finally {
      setBusyId(null);
    }
  }

  function openDirectAdd() {
    setDirectForm({ ...INITIAL_DIRECT, store_id: locations[0] ? String(locations[0].id) : '' });
    setDirectMode('existing');
    setDirectImage(null);
    setActionError('');
    setDirectOpen(true);
  }

  function closeDirectAdd() {
    if (directBusy) return;
    setDirectOpen(false);
    setDirectForm(INITIAL_DIRECT);
    setDirectImage(null);
  }

  async function addDirectly(event) {
    event.preventDefault();
    setDirectBusy(true);
    setActionError('');
    let body;
    if (directMode === 'existing') {
      body = { store_id: Number(directForm.store_id), product_id: Number(directForm.product_id), quantity: Number(directForm.quantity) };
    } else {
      body = new FormData();
      body.append('store_id', directForm.store_id);
      body.append('name', directForm.name.trim());
      body.append('details', directForm.details.trim());
      body.append('price', directForm.price);
      body.append('quantity', directForm.quantity);
      if (directImage) body.append('image', directImage);
    }
    try {
      await directAddProductRequest(body);
      showToast({ message: 'أُضيفت الكمية إلى الموقع المختار', type: 'success' });
      setDirectOpen(false);
      setDirectForm(INITIAL_DIRECT);
      setDirectImage(null);
      reload();
    } catch (error) {
      console.error('ProductRequestsManagementPage.addDirectly: direct stock addition failed', {
        storeId: directForm.store_id,
        productId: directForm.product_id || null,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422 ? 'راجع الموقع والكمية وبيانات البطاقة.' : describeApiError(error, 'تعذّرت إضافة الكمية'));
    } finally {
      setDirectBusy(false);
    }
  }

  const requestTitle = (item) => item.proposal?.name || item.product?.name || item.resolved_product?.name || 'بطاقة صنف';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div><h1>طلبات المنتجات</h1><p>راجع الإضافات وتعديلات البطاقات المشتركة. قرار أي مراجع يحسم الطلب مرة واحدة.</p></div>
        <div className={styles.headerActions}><Button variant="outline" icon={RefreshCw} onClick={reload} disabled={isLoading}>تحديث</Button><Button icon={Plus} onClick={openDirectAdd} disabled={!locations.length}>إضافة مباشرة</Button></div>
      </header>

      <nav className={styles.sections} aria-label="طلبات المنتجات">
        <button type="button" aria-current={section === 'addition' ? 'page' : undefined} onClick={() => setSection('addition')}><Package size={18} />طلبات الإضافة<span>{toArabicNum(pendingRequestCounts.addition)}</span></button>
        <button type="button" aria-current={section === 'modification' ? 'page' : undefined} onClick={() => setSection('modification')}><ClipboardList size={18} />طلبات تعديل البطاقة<span>{toArabicNum(pendingRequestCounts.modification)}</span></button>
      </nav>

      {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}
      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {isLoading ? <div className={styles.loading} role="status">جاري تحميل الطلبات...</div> : null}
      {!isLoading && visibleRequests.length === 0 ? <EmptyState icon={ClipboardList} title="لا توجد طلبات في هذا القسم" description="ستظهر الطلبات الجديدة هنا بعد إرسالها من المواقع." /> : null}

      {!isLoading && visibleRequests.length > 0 ? <div className={styles.requestList}>{visibleRequests.map((item) => {
        const draft = draftFor(item);
        const imageUrl = resolveImageUrl(item.proposal?.image || item.product?.image);
        const rejectOpen = Boolean(rejectTargets[`${item.id}:open`]);
        const sceneInProposalGallery = item.proposal?.gallery?.entries?.some((entry) => entry.source === 'marketing_scene');
        const linkSceneReview = item.type === 'addition' && Boolean(linkTargets[item.id]) && item.proposal?.marketing_scene?.status === 'pending';
        const showSceneReview = Boolean(item.proposal?.marketing_scene?.preview_url)
          && (linkSceneReview || (item.status === 'pending' && !sceneInProposalGallery));
        return <article className={styles.requestCard} key={item.id}>
          <div className={styles.cardHeader}><div><h2>{requestTitle(item)}</h2><p>{item.number} · {item.store.name} · {item.requester.name}</p></div><Badge text={STATUS_LABELS[item.status] || item.status} variant={statusVariant(item.status)} /></div>
          <div className={styles.cardBody}>
            {imageUrl ? <img className={styles.productImage} src={imageUrl} alt={requestTitle(item)} /> : <div className={styles.productImage} aria-hidden="true"><Package size={25} /></div>}
            <div className={styles.requestContent}>
              <div className={styles.requestFacts}><span>{item.type === 'addition' ? `الكمية المطلوبة: ${toArabicNum(item.quantity)}` : 'تعديل بيانات البطاقة المشتركة'}</span>{item.type === 'addition' ? <span>الموقع: {item.store.name}</span> : null}</div>
              {showSceneReview ? (
                <div className={styles.sceneReview}>
                  <img src={resolveImageUrl(item.proposal.marketing_scene.preview_url)} alt={`المشهد التسويقي للطلب ${item.number}`} />
                  {linkSceneReview ? (
                    <label><input type="checkbox" aria-label={`اعتماد المشهد التسويقي ${item.number}`} checked={Boolean(sceneApprovals[item.id])} disabled={item.proposal.marketing_scene.status !== 'pending'} onChange={(event) => setSceneApprovals((current) => ({ ...current, [item.id]: event.target.checked }))} />{english ? 'Append the scene to the linked product if space is available' : 'إضافة المشهد إلى البطاقة المرتبطة إذا توفرت مساحة'}</label>
                  ) : item.status === 'pending' && !item.proposal?.gallery?.entries?.some((entry) => entry.source === 'marketing_scene') ? (
                    <Button size="sm" variant="outline" icon={ImagePlus} loading={busyId === item.id} disabled={busyId !== null} onClick={() => addSceneToGallery(item)}>{english ? 'Add scene to proposed gallery' : 'إضافة المشهد إلى المعرض المقترح'}</Button>
                  ) : null}
                </div>
              ) : null}
              {item.proposal?.gallery_publication?.status === 'approved_pending_publication' ? <p className={styles.sceneStatus}>{english ? 'The approval is saved, but gallery publication is waiting to finish. Retry publication later.' : 'اعتمد الطلب، لكن نشر المعرض ما زال معلقًا. أعد المحاولة لاحقًا.'}</p> : null}
              {item.proposal?.marketing_scene?.status === 'not_approved' ? <p className={styles.sceneStatus}>لم يُعتمد المشهد التسويقي.</p> : null}
              {item.type === 'addition' && linkTargets[item.id] ? <p className={styles.sceneStatus}>{english ? 'Linking preserves the selected product gallery. The submitted gallery proposal is discarded.' : 'يحافظ الربط على معرض البطاقة المختارة، ويُهمل المعرض المقترح للطلب.'}</p> : null}
              {item.status === 'pending' && item.proposal?.gallery && !(item.type === 'addition' && linkTargets[item.id]) ? (
                <ProposalGalleryEditor
                  key={item.id}
                  baseFingerprint={item.proposal.gallery.base_fingerprint}
                  baseRevision={item.proposal.gallery.revision}
                  initialEntries={item.proposal.gallery.entries}
                  onChange={(value) => updateGalleryDraft(item.id, value)}
                  heading={english ? 'Review the proposed gallery' : 'مراجعة المعرض المقترح'}
                  description={english ? 'Restore requested removals, adjust order or primary image, and approve the final gallery.' : 'استعد الصور المطلوبة للحذف، وعدّل الترتيب أو الصورة الأساسية، ثم اعتمد المعرض النهائي.'}
                />
              ) : null}
              {item.status === 'pending' ? <div className={styles.reviewFields}>
                {(item.type === 'modification' || !item.product) ? <>
                  <label>اسم البطاقة<input aria-label={`اسم البطاقة ${item.number}`} value={draft.name} onChange={(event) => updateDraft(item, 'name', event.target.value)} /></label>
                  <label>السعر المعتمد<input aria-label={`السعر المعتمد ${item.number}`} type="number" min="0" step="0.01" value={draft.price} onChange={(event) => updateDraft(item, 'price', event.target.value)} /></label>
                  <label className={styles.wideField}>المواصفات<textarea aria-label={`المواصفات ${item.number}`} rows={2} value={draft.details} onChange={(event) => updateDraft(item, 'details', event.target.value)} /></label>
                </> : null}
                {item.type === 'addition' ? <label className={styles.wideField}>ربط ببطاقة موجودة<select aria-label={`بطاقة الربط ${item.number}`} value={linkTargets[item.id] || ''} onChange={(event) => selectLink(item, event.target.value)}><option value="">اختر بطاقة عند وجود تكرار</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatCurrency(product.price)}</option>)}</select></label> : null}
              </div> : null}
              {item.status !== 'pending' ? <div className={styles.resolution} role="status">{item.status === 'rejected' ? <XCircle size={18} /> : <BadgeCheck size={18} />}<span>حسمه {item.reviewer?.name || 'مراجع'}{item.resolved_product ? ` · البطاقة: ${item.resolved_product.name}` : ''}{item.rejection_reason ? ` · السبب: ${item.rejection_reason}` : ''}</span></div> : null}
              {item.status === 'pending' ? <section className={styles.impactPreview} aria-label={`أثر القرار ${item.number}`}>
                <h3>أثر القرار على رصيد الموقع</h3>
                {item.type === 'modification' ? <p>تعديل البطاقة لا يغيّر رصيد الموقع.</p> : <>
                  <p>معاينة {linkTargets[item.id] ? 'عند الربط بالبطاقة المختارة' : 'عند اعتماد الإضافة'}، قد يتغير الرصيد قبل تثبيت القرار.</p>
                  {linkTargets[item.id] && linkPreviews[item.id]?.loading ? <p role="status">جاري تحميل الرصيد...</p> : linkTargets[item.id] && (!linkPreviews[item.id] || linkPreviews[item.id].error) ? <p role="alert">تعذّرت معاينة الرصيد. أعد اختيار البطاقة للمحاولة مجددًا.</p> :
                    <table><thead><tr><th scope="col">الموقع</th><th scope="col">قبل القرار</th><th scope="col">بعد القرار</th></tr></thead>
                      <tbody><tr><th scope="row">{item.store.name}</th><td>{toArabicNum(linkTargets[item.id] ? linkPreviews[item.id].before : item.preview_quantity)}</td><td>{toArabicNum(linkTargets[item.id] ? linkPreviews[item.id].after : item.preview_quantity + item.quantity)}</td></tr></tbody>
                    </table>}
                </>}
              </section> : null}
              {item.impact ? <p className={styles.impact}>رصيد {item.store.name}: {toArabicNum(item.impact.before?.quantity ?? 0)} ← {toArabicNum(item.impact.after?.quantity ?? 0)}</p> : null}
            </div>
          </div>
          {item.status === 'pending' ? <div className={styles.actions}>
            {item.type === 'addition' ? <Button size="sm" variant="outline" icon={Package} loading={busyId === item.id} disabled={busyId !== null || !linkTargets[item.id]} onClick={() => decide(item, 'link')}>ربط بالبطاقة المختارة</Button> : null}
            <Button size="sm" icon={BadgeCheck} loading={busyId === item.id} disabled={busyId !== null} onClick={() => decide(item, 'approve')}>{item.type === 'modification' ? 'اعتماد التعديل' : 'اعتماد الإضافة'}</Button>
            {!rejectOpen ? <Button size="sm" variant="ghost" icon={XCircle} disabled={busyId !== null} onClick={() => setRejectTargets((current) => ({ ...current, [`${item.id}:open`]: true }))}>رفض الطلب</Button> : null}
            {rejectOpen ? <div className={styles.rejectAction}><input aria-label={`سبب رفض ${item.number}`} value={rejectTargets[item.id] || ''} onChange={(event) => setRejectTargets((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="سبب الرفض" /><Button size="sm" variant="danger" loading={busyId === item.id} disabled={busyId !== null || !rejectTargets[item.id]?.trim()} onClick={() => decide(item, 'reject')}>تأكيد الرفض</Button></div> : null}
          </div> : null}
          {item.proposal?.gallery_publication?.status === 'approved_pending_publication' ? <div className={styles.actions}><Button size="sm" variant="outline" icon={RefreshCw} loading={busyId === item.id} disabled={busyId !== null} onClick={() => retryScenePublication(item)}>{english ? 'Finish gallery publication' : 'إكمال نشر المعرض'}</Button></div> : null}
        </article>;
      })}</div> : null}

      <Modal isOpen={directOpen} onClose={closeDirectAdd} title="إضافة واعتماد بضاعة لموقع" size="lg" closeOnBackdrop={!directBusy} footer={<div className={styles.modalFooter}><span>الاعتماد الفوري يضيف الكمية للموقع المختار فقط.</span><div><Button variant="ghost" onClick={closeDirectAdd} disabled={directBusy}>إلغاء</Button><Button type="submit" form="admin-direct-add" icon={BadgeCheck} loading={directBusy}>إضافة واعتماد</Button></div></div>}>
        <form id="admin-direct-add" className={styles.directForm} onSubmit={addDirectly}>
          <label>الموقع<select required value={directForm.store_id} onChange={(event) => setDirectForm((current) => ({ ...current, store_id: event.target.value }))}><option value="">اختر متجرًا أو مستودعًا</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}{location.kind === 'warehouse' ? ' · مستودع' : ''}</option>)}</select></label>
          <label>نوع البطاقة<select value={directMode} onChange={(event) => { setDirectMode(event.target.value); setDirectForm((current) => ({ ...INITIAL_DIRECT, store_id: current.store_id })); }}><option value="existing">بطاقة معتمدة</option><option value="new">بطاقة جديدة</option></select></label>
          {directMode === 'existing' ? <label className={styles.wideField}>الصنف<select required value={directForm.product_id} onChange={(event) => setDirectForm((current) => ({ ...current, product_id: event.target.value }))}><option value="">اختر بطاقة</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatCurrency(product.price)}</option>)}</select></label> : <>
            <label>اسم الصنف<input required maxLength={255} value={directForm.name} onChange={(event) => setDirectForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label>السعر المعتمد<input required type="number" min="0" step="0.01" value={directForm.price} onChange={(event) => setDirectForm((current) => ({ ...current, price: event.target.value }))} /></label>
            <label className={styles.wideField}>المادة والمواصفات<textarea required rows={3} value={directForm.details} onChange={(event) => setDirectForm((current) => ({ ...current, details: event.target.value }))} /></label>
            <label className={`${styles.upload} ${styles.wideField}`}><ImagePlus size={18} aria-hidden="true" />صورة البطاقة<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDirectImage(event.target.files?.[0] || null)} /></label>
          </>}
          <label>الكمية<input required type="number" min="1" step="1" value={directForm.quantity} onChange={(event) => setDirectForm((current) => ({ ...current, quantity: event.target.value }))} /></label>
          {actionError ? <p className={`${styles.error} ${styles.wideField}`} role="alert">{actionError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
