import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, CircleCheck, ImagePlus, Package, Plus, RefreshCw, Truck, X, XCircle } from 'lucide-react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import ProductRequestQueue from '../../../../shared/ProductRequestQueue.jsx';
import RestockReviewLine from './RestockReviewLine.jsx';
import { RestockRequestFooter, RestockRequestHead } from '../../../../shared/RestockLineSummary.jsx';
import restockStyles from '../../../../shared/restockLine.module.css';
import {
  describeApiError,
  directAddProductRequest,
  fetchProductRequestLocations,
  fetchProductRequestLinkPreview,
  fetchProductRequests,
  fetchProducts,
  reviewProductRequest,
} from '../../api/adminApi.js';
import { formatCurrency, toLatinNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './ProductRequestsManagement.module.css';

const INITIAL_DIRECT = { store_id: '', product_id: '', name: '', details: '', price: '', quantity: '' };
const STATUS_LABELS = { pending: 'بانتظار المراجعة', approved: 'تم الاعتماد', linked: 'تم الربط', rejected: 'مرفوض' };

function statusText(status, english) {
  if (english) return ({ pending: 'Awaiting review', processing: 'In review', partially_fulfilled: 'Partially fulfilled', awaiting_purchase: 'Awaiting purchase', fulfilled: 'Fulfilled', closed: 'Closed', approved: 'Approved', linked: 'Linked', rejected: 'Rejected', mixed: 'Mixed status' })[status] || status;
  return ({ ...STATUS_LABELS, processing: 'قيد المراجعة', partially_fulfilled: 'تلبية جزئية', awaiting_purchase: 'بانتظار الشراء', fulfilled: 'تمت التلبية', closed: 'مغلق', mixed: 'حالات متعددة' })[status] || status;
}

function statusVariant(status) {
  if (['pending', 'processing', 'partially_fulfilled', 'awaiting_purchase', 'mixed'].includes(status)) return 'warning';
  if (status === 'closed') return 'default';
  if (status === 'rejected') return 'danger';
  return 'success';
}

export default function ProductRequestsManagementPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const formatDigits = toLatinNum;
  const { showToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [section, setSection] = useState('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [requestSort, setRequestSort] = useState('newest');
  const [drafts, setDrafts] = useState({});
  const [sceneApprovals, setSceneApprovals] = useState({});
  const [linkTargets, setLinkTargets] = useState({});
  const [linkPreviews, setLinkPreviews] = useState({});
  const previewSequence = useRef({});
  const hasLoadedRequests = useRef(false);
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
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [restockFeedback, setRestockFeedback] = useState(null);
  const feedbackRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    if (!hasLoadedRequests.current) setIsLoading(true);
    Promise.all([fetchProductRequests(options), fetchProducts(options), fetchProductRequestLocations(options)])
      .then(([requestData, productData, locationData]) => {
        setRequests(requestData?.requests ?? []);
        setProducts(productData?.products ?? []);
        setLocations(locationData?.locations ?? []);
        hasLoadedRequests.current = true;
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

  useEffect(() => {
    if (!restockFeedback) return undefined;
    const frame = window.requestAnimationFrame(() => feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    return () => window.cancelAnimationFrame(frame);
  }, [restockFeedback]);

  const reload = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  function openRequest(item) {
    setRestockFeedback(null);
    setSelectedRequestId(item.id);
  }

  const reviewCopy = english ? {
    name: 'Name', price: 'Approved price', details: 'Specifications', link: 'Link to an existing card', chooseLink: 'Choose a card if this request is a duplicate',
    impact: 'Decision impact', impactTitle: 'Impact on location stock', modificationImpact: 'Editing the shared card does not change this location’s stock.',
    approvalImpact: 'Preview after approval. The balance may change before the decision is saved.', linkImpact: 'Preview when linked to the selected card. The balance may change before the decision is saved.',
    loadingBalance: 'Loading balance...', previewError: 'The balance preview failed. Choose the card again to retry.',
    linkButton: 'Link to selected card', approveEdit: 'Approve edit', approveAddition: 'Approve addition', reject: 'Reject request',
    rejectionReason: 'Rejection reason', confirmReject: 'Confirm rejection', location: 'Location', before: 'Before', after: 'After',
    approveScene: 'Approve the scene and add it to the product gallery', sceneAdded: 'The marketing scene was added to the product gallery.',
    sceneWaiting: 'The request was approved, but the scene is waiting to publish. Its image is saved for a retry.',
    sceneNotApproved: 'The marketing scene was not approved.', retryScene: 'Retry scene publishing',
  } : {
    name: 'اسم البطاقة', price: 'السعر المعتمد', details: 'المواصفات', link: 'ربط ببطاقة موجودة', chooseLink: 'اختر بطاقة عند وجود تكرار',
    impact: 'أثر القرار', impactTitle: 'أثر القرار على رصيد الموقع', modificationImpact: 'تعديل البطاقة لا يغيّر رصيد الموقع.',
    approvalImpact: 'معاينة بعد الاعتماد، قد يتغير الرصيد قبل تثبيت القرار.', linkImpact: 'معاينة عند الربط بالبطاقة المختارة، قد يتغير الرصيد قبل تثبيت القرار.',
    loadingBalance: 'جاري تحميل الرصيد...', previewError: 'تعذّرت معاينة الرصيد. أعد اختيار البطاقة للمحاولة مجدداً.',
    linkButton: 'ربط بالبطاقة المختارة', approveEdit: 'اعتماد التعديل', approveAddition: 'اعتماد الإضافة', reject: 'رفض الطلب',
    rejectionReason: 'سبب الرفض', confirmReject: 'تأكيد الرفض', location: 'الموقع', before: 'قبل القرار', after: 'بعد القرار',
    approveScene: 'اعتماد المشهد وإضافته إلى معرض المنتج', sceneAdded: 'أُضيف المشهد التسويقي إلى معرض المنتج.',
    sceneWaiting: 'اعتمد الطلب، لكن المشهد ينتظر النشر. بقيت صورته محفوظة للمحاولة مجدداً.',
    sceneNotApproved: 'لم يُعتمد المشهد التسويقي.', retryScene: 'إكمال نشر المشهد',
  };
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
    try {
      await reviewProductRequest(item.id, payload);
      showToast({ message: decision === 'reject' ? 'رُفض الطلب مع حفظ السبب' : 'حُسم الطلب وسُجّل أثره مرة واحدة', type: 'success' });
      setSelectedRequestId(null);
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
      const stillPending = result?.request?.proposal?.marketing_scene?.status === 'approved_pending_publication';
      showToast({
        message: stillPending ? 'تم اعتماد المنتج، لكن تعذّر نشر المشهد. أعد المحاولة عند عودة التخزين.' : 'اكتمل نشر المشهد التسويقي.',
        type: stillPending ? 'warning' : 'success',
      });
      setSelectedRequestId(null);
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
      <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <header className={styles.header}>
        <div><h1>{english ? 'Product requests' : 'طلبات المنتجات'}</h1><p>{english ? 'Review additions and shared card edits. Each request is resolved once.' : 'راجع الإضافات وتعديلات البطاقات المشتركة. قرار أي مراجع يحسم الطلب مرة واحدة.'}</p></div>
        <div className={styles.headerActions}><Button variant="outline" icon={RefreshCw} onClick={reload} disabled={isLoading}>{english ? 'Refresh' : 'تحديث'}</Button><Button icon={Plus} onClick={openDirectAdd} disabled={!locations.length}>{english ? 'Direct stock addition' : 'إضافة مباشرة'}</Button></div>
      </header>

      {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}
      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
      {!isLoading ? <ProductRequestQueue
        requests={requests}
        lang={english ? 'en' : 'ar'}
        typeFilter={section}
        onTypeFilterChange={setSection}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        sortBy={requestSort}
        onSortByChange={setRequestSort}
        openRequest={openRequest}
        imageFor={resolveImageUrl}
      /> : null}

      {(() => {
        const item = requests.find((request) => request.id === selectedRequestId);
        if (!item) return null;
        const closeRequest = () => setSelectedRequestId(null);
        const title = `${english ? 'Review Request' : 'مراجعة الطلب'} ${item.number}`;
        const closeLabel = english ? 'Close' : 'إغلاق';
        if (item.type === 'restock') {
          return <Modal isOpen onClose={closeRequest} title={title} size="xl" variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={closeLabel} footer={<RestockRequestFooter english={english} onBack={closeRequest} />}>
            <div className={restockStyles.review} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
              <RestockRequestHead request={item} english={english} />
              {restockFeedback ? <div ref={feedbackRef} role="status" aria-live="polite" className={restockStyles.feedbackBanner}>
                <div className={restockStyles.feedbackBody}>
                  <span className={restockStyles.feedbackIcon}><CircleCheck size={19} aria-hidden="true" /></span>
                  <div><strong>{restockFeedback.title}</strong><p>{restockFeedback.message}</p></div>
                </div>
                <div className={restockStyles.feedbackActions}>
                  {restockFeedback.showTransfers ? <button type="button" className={`${restockStyles.feedbackPrimaryBtn} ${restockStyles.restockBtnPrimary}`} onClick={() => { closeRequest(); onNavigate?.('stock-transfers'); }}><Truck size={15} aria-hidden="true" />{english ? 'View in Transfers' : 'عرض في التحويلات'}</button> : null}
                  <button type="button" aria-label={english ? 'Dismiss confirmation' : 'إغلاق الإشعار'} className={restockStyles.feedbackDismissBtn} onClick={() => setRestockFeedback(null)}><X size={15} aria-hidden="true" /></button>
                </div>
              </div> : null}
              <div className={restockStyles.restockLines}>{item.lines?.map((line) => <RestockReviewLine key={line.id} line={line} requestNumber={item.number} requesterName={item.store?.name || ''} english={english} onReload={reload} onFeedback={setRestockFeedback} />)}</div>
            </div>
          </Modal>;
        }
        const rejectOpen = Boolean(rejectTargets[`${item.id}:open`]);
        return <Modal isOpen onClose={closeRequest} title={title} size="xl" closeLabel={closeLabel}>
          <article className={styles.requestCard}>
            <header className={styles.cardHeader}>
              <div><h2>{requestTitle(item)}</h2><p>{item.number} · {item.store?.name} · {item.requester?.name}</p></div>
              <Badge text={statusText(item.status, english)} variant={statusVariant(item.status)} />
            </header>
            <>
              <div className={styles.cardBody}>
                {resolveImageUrl(item.proposal?.image || item.product?.image)
                  ? <img className={styles.productImage} src={resolveImageUrl(item.proposal?.image || item.product?.image)} alt={requestTitle(item)} />
                  : <div className={styles.productImage} aria-hidden="true"><Package size={25} /></div>}
                <div className={styles.requestContent}>
                  <div className={styles.requestFacts}><span>{item.type === 'addition' ? `${english ? 'Requested quantity' : 'الكمية المطلوبة'}: ${formatDigits(item.quantity)}` : (english ? 'Shared card edit request' : 'تعديل بيانات البطاقة المشتركة')}</span>{item.type === 'addition' ? <span>{english ? 'Location' : 'الموقع'}: {item.store.name}</span> : null}</div>
                  {item.proposal?.marketing_scene?.preview_url ? <div className={styles.sceneReview}><img src={resolveImageUrl(item.proposal.marketing_scene.preview_url)} alt={`${english ? 'Marketing scene for request' : 'المشهد التسويقي للطلب'} ${item.number}`} /><label><input type="checkbox" aria-label={`${reviewCopy.approveScene} ${item.number}`} checked={item.proposal.marketing_scene.status === 'approved_pending_publication' || Boolean(sceneApprovals[item.id])} disabled={item.proposal.marketing_scene.status !== 'pending'} onChange={(event) => setSceneApprovals((current) => ({ ...current, [item.id]: event.target.checked }))} />{reviewCopy.approveScene}</label></div> : null}
                  {item.proposal?.marketing_scene?.status === 'approved' ? <p className={styles.sceneStatus}>{reviewCopy.sceneAdded}</p> : null}
                  {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <p className={styles.sceneStatus}>{reviewCopy.sceneWaiting}</p> : null}
                  {item.proposal?.marketing_scene?.status === 'not_approved' ? <p className={styles.sceneStatus}>{reviewCopy.sceneNotApproved}</p> : null}
                  {item.status === 'pending' ? <div className={styles.reviewFields}>
                    {(item.type === 'modification' || !item.product) ? <>
                      <label>{reviewCopy.name}<input aria-label={`${reviewCopy.name} ${item.number}`} value={draftFor(item).name} onChange={(event) => updateDraft(item, 'name', event.target.value)} /></label>
                      <label>{reviewCopy.price}<input aria-label={`${reviewCopy.price} ${item.number}`} type="number" min="0" step="0.01" value={draftFor(item).price} onChange={(event) => updateDraft(item, 'price', event.target.value)} /></label>
                      <label className={styles.wideField}>{reviewCopy.details}<textarea aria-label={`${reviewCopy.details} ${item.number}`} rows={2} value={draftFor(item).details} onChange={(event) => updateDraft(item, 'details', event.target.value)} /></label>
                    </> : null}
                    {item.type === 'addition' ? <label className={styles.wideField}>{reviewCopy.link}<select aria-label={`${reviewCopy.link} ${item.number}`} value={linkTargets[item.id] || ''} onChange={(event) => selectLink(item, event.target.value)}><option value="">{reviewCopy.chooseLink}</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatCurrency(product.price)}</option>)}</select></label> : null}
                  </div> : null}
                  {item.status !== 'pending' ? <div className={styles.resolution} role="status">{item.status === 'rejected' ? <XCircle size={18} /> : <BadgeCheck size={18} />}<span>{english ? 'Resolved by' : 'حسمه'} {item.reviewer?.name || (english ? 'Reviewer' : 'مراجع')}{item.resolved_product ? ` · ${english ? 'Product' : 'البطاقة'}: ${item.resolved_product.name}` : ''}{item.rejection_reason ? ` · ${reviewCopy.rejectionReason}: ${item.rejection_reason}` : ''}</span></div> : null}
                  {item.status === 'pending' ? <section className={styles.impactPreview} aria-label={`${reviewCopy.impact} ${item.number}`}>
                    <h3>{reviewCopy.impactTitle}</h3>
                    {item.type === 'modification' ? <p>{reviewCopy.modificationImpact}</p> : <>
                      <p>{linkTargets[item.id] ? reviewCopy.linkImpact : reviewCopy.approvalImpact}</p>
                      {linkTargets[item.id] && linkPreviews[item.id]?.loading ? <p role="status">{reviewCopy.loadingBalance}</p> : linkTargets[item.id] && (!linkPreviews[item.id] || linkPreviews[item.id].error) ? <p role="alert">{reviewCopy.previewError}</p> : <table><thead><tr><th scope="col">{reviewCopy.location}</th><th scope="col">{reviewCopy.before}</th><th scope="col">{reviewCopy.after}</th></tr></thead><tbody><tr><th scope="row">{item.store.name}</th><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].before : item.preview_quantity)}</td><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].after : item.preview_quantity + item.quantity)}</td></tr></tbody></table>}
                    </>}
                  </section> : null}
                  {item.impact ? <p className={styles.impact}>{english ? `Balance at ${item.store.name}:` : `رصيد ${item.store.name}:`} {formatDigits(item.impact.before?.quantity ?? 0)} ← {formatDigits(item.impact.after?.quantity ?? 0)}</p> : null}
                </div>
              </div>
              {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
              {item.status === 'pending' ? <div className={styles.actions}>
                {item.type === 'addition' && !item.linked_product_id ? <Button size="sm" variant="outline" icon={Package} loading={busyId === item.id} disabled={busyId !== null || !linkTargets[item.id]} onClick={() => decide(item, 'link')}>{reviewCopy.linkButton}</Button> : null}
                <Button size="sm" icon={BadgeCheck} loading={busyId === item.id} disabled={busyId !== null} onClick={() => decide(item, 'approve')}>{item.type === 'modification' ? reviewCopy.approveEdit : reviewCopy.approveAddition}</Button>
                {!rejectOpen ? <Button size="sm" variant="ghost" icon={XCircle} disabled={busyId !== null} onClick={() => setRejectTargets((current) => ({ ...current, [`${item.id}:open`]: true }))}>{reviewCopy.reject}</Button> : null}
                {rejectOpen ? <div className={styles.rejectAction}><input aria-label={`${reviewCopy.rejectionReason} ${item.number}`} value={rejectTargets[item.id] || ''} onChange={(event) => setRejectTargets((current) => ({ ...current, [item.id]: event.target.value }))} placeholder={reviewCopy.rejectionReason} /><Button size="sm" variant="danger" loading={busyId === item.id} disabled={busyId !== null || !rejectTargets[item.id]?.trim()} onClick={() => decide(item, 'reject')}>{reviewCopy.confirmReject}</Button></div> : null}
              </div> : null}
              {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <div className={styles.actions}><Button size="sm" variant="outline" icon={RefreshCw} loading={busyId === item.id} disabled={busyId !== null} onClick={() => retryScenePublication(item)}>{reviewCopy.retryScene}</Button></div> : null}
            </>
          </article>
        </Modal>;
      })()}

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
