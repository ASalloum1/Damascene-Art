import { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, BadgeCheck, ClipboardList, ExternalLink, ImagePlus, Package, Plus, RefreshCw, Store, XCircle } from 'lucide-react';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductRequestQueue from '../../../shared/ProductRequestQueue.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ProductRequestsPage.module.css';

const INITIAL_DIRECT = { product_id: '', name: '', details: '', price: '', quantity: '' };

function statusLabel(status, english) {
  const labels = english
    ? { pending: 'Awaiting review', approved: 'Approved', linked: 'Linked', rejected: 'Rejected', processing: 'In review' }
    : { pending: 'بانتظار المراجعة', approved: 'تم الاعتماد', linked: 'تم الربط', rejected: 'مرفوض', processing: 'قيد المراجعة' };
  return labels[status] || status;
}

function StatusBadge({ status, english }) {
  const variant = status === 'pending' ? 'warning' : status === 'rejected' ? 'danger' : 'success';
  return <Badge text={statusLabel(status, english)} variant={variant} />;
}

export default function ProductRequestsPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const formatDigits = toLatinNum;
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const requestsResource = useStoreResource('productRequests');
  const productsResource = useStoreResource('products');
  const requests = useMemo(() => requestsResource.data?.requests ?? [], [requestsResource.data]);
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [section, setSection] = useState('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [requestSort, setRequestSort] = useState('newest');
  const [drafts, setDrafts] = useState({});
  const [sceneApprovals, setSceneApprovals] = useState({});
  const [linkTargets, setLinkTargets] = useState({});
  const [linkPreviews, setLinkPreviews] = useState({});
  const previewSequence = useRef({});
  const [rejectTargets, setRejectTargets] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [directOpen, setDirectOpen] = useState(false);
  const [directMode, setDirectMode] = useState('existing');
  const [directForm, setDirectForm] = useState(INITIAL_DIRECT);
  const [directImage, setDirectImage] = useState(null);
  const [directBusy, setDirectBusy] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState(null);

  const visibleRequests = useMemo(() => requests
    .filter((item) => item.type !== 'restock')
    .filter((item) => section === 'all' || item.type === section)
    .filter((item) => statusFilter === 'all' || ['pending', 'processing'].includes(item.status))
    , [requests, section, statusFilter]);

  function openRequest(item) {
    setSelectedRequestId(item.id);
  }

  const reviewTypeText = (type) => ({
    addition: english ? 'Addition' : 'إضافة',
    modification: english ? 'Card edit' : 'تعديل البطاقة',
    restock: english ? 'Restock' : 'تعبئة',
  }[type] || type);
  const openOriginalLabel = english ? 'Open original request' : 'فتح الطلب الأصلي';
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

  function updateDraft(item, key, value) {
    setDrafts((current) => ({ ...current, [item.id]: { ...draftFor(item), [key]: value } }));
  }

  async function selectLink(item, productId) {
    setLinkTargets((current) => ({ ...current, [item.id]: productId }));
    const sequence = (previewSequence.current[item.id] || 0) + 1;
    previewSequence.current[item.id] = sequence;
    setLinkPreviews((current) => ({ ...current, [item.id]: productId ? { loading: true } : null }));
    if (!productId) return;
    try {
      const result = await request('productRequestLinkPreview', item.id, productId);
      if (previewSequence.current[item.id] === sequence) {
        setLinkPreviews((current) => ({ ...current, [item.id]: result.preview }));
      }
    } catch (error) {
      console.error('ProductRequestsPage.selectLink: preview failed', { requestId: item.id, productId, status: error?.status });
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
      await request('reviewProductRequest', item.id, payload);
      showToast({ message: decision === 'reject' ? 'رُفض الطلب مع حفظ السبب' : 'حُسم الطلب وسُجّل أثره مرة واحدة', type: 'success' });
      setSelectedRequestId(null);
      requestsResource.refresh();
      productsResource.refresh();
    } catch (error) {
      console.error('ProductRequestsPage.decide: review action failed', {
        requestId: item.id,
        decision,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422 ? 'راجع السعر أو سبب الرفض أو البطاقة المختارة.' : 'تعذّر حفظ القرار. حدّث القائمة وحاول مجددًا.');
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
      const result = await request('reviewProductRequest', item.id, payload);
      const stillPending = result?.request?.proposal?.marketing_scene?.status === 'approved_pending_publication';
      showToast({
        message: stillPending ? 'تم اعتماد المنتج، لكن تعذّر نشر المشهد. أعد المحاولة عند عودة التخزين.' : 'اكتمل نشر المشهد التسويقي.',
        type: stillPending ? 'warning' : 'success',
      });
      setSelectedRequestId(null);
      requestsResource.refresh();
      productsResource.refresh();
    } catch (error) {
      console.error('ProductRequestsPage.retryScenePublication: retry failed', {
        requestId: item.id,
        status: error?.status,
      });
      setActionError('تعذّر إكمال نشر المشهد. بقيت صورته محفوظة للمحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  }

  function closeDirect() {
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
      body = { product_id: Number(directForm.product_id), quantity: Number(directForm.quantity) };
    } else {
      body = new FormData();
      body.append('name', directForm.name.trim());
      body.append('details', directForm.details.trim());
      body.append('price', directForm.price);
      body.append('quantity', directForm.quantity);
      if (directImage) body.append('image', directImage);
    }
    try {
      await request('directAddProductRequest', body);
      showToast({ message: 'أُضيفت الكمية مباشرة إلى متجر الأونلاين', type: 'success' });
      setDirectOpen(false);
      setDirectForm(INITIAL_DIRECT);
      setDirectImage(null);
      requestsResource.refresh();
      productsResource.refresh();
    } catch (error) {
      console.error('ProductRequestsPage.addDirectly: direct stock addition failed', {
        productId: directForm.product_id || null,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422 ? 'راجع الكمية وبيانات البطاقة.' : 'تعذّر إضافة الكمية. حدّث الصفحة وحاول مجددًا.');
    } finally {
      setDirectBusy(false);
    }
  }

  const requestTitle = (item) => item.proposal?.name || item.product?.name || item.resolved_product?.name || 'بطاقة صنف';

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <header className={styles.header}>
        <div><h1>{english ? 'Review Requests' : 'مراجعة طلبات المنتجات'}</h1><p>{english ? 'Review additions and card edits. The first reviewer’s decision is recorded once against the correct location.' : 'قرار أحد المراجعين يحسم الطلب لكليهما ويحفظ أثر الكمية على الموقع الصحيح.'}</p></div>
        <div className={styles.headerActions}>
          <Button variant="outline" icon={RefreshCw} onClick={requestsResource.refresh} disabled={requestsResource.isLoading}>{english ? 'Refresh' : 'تحديث'}</Button>
          <Button icon={Plus} onClick={() => { setDirectForm(INITIAL_DIRECT); setDirectMode('existing'); setDirectOpen(true); }}>{english ? 'Direct stock addition' : 'إضافة مباشرة للأونلاين'}</Button>
        </div>
      </header>

      <nav className={styles.sections} role="tablist" aria-label={english ? 'Product requests' : 'طلبات المنتجات'}>
        <button type="button" role="tab" aria-selected={section === 'all'} aria-current={section === 'all' ? 'page' : undefined} onClick={() => setSection('all')}><ClipboardList size={18} />{english ? 'All' : 'الكل'}<span>{formatDigits(requests.filter((item) => ['addition', 'modification'].includes(item.type) && item.status === 'pending').length)}</span></button>
        <button type="button" role="tab" aria-selected={section === 'addition'} aria-current={section === 'addition' ? 'page' : undefined} onClick={() => setSection('addition')}><Package size={18} />{english ? 'Additions' : 'طلبات الإضافة'}<span>{formatDigits(requests.filter((item) => item.type === 'addition' && item.status === 'pending').length)}</span></button>
        <button type="button" role="tab" aria-selected={section === 'modification'} aria-current={section === 'modification' ? 'page' : undefined} onClick={() => setSection('modification')}><ClipboardList size={18} />{english ? 'Card edits' : 'طلبات تعديل البطاقة'}<span>{formatDigits(requests.filter((item) => item.type === 'modification' && item.status === 'pending').length)}</span></button>
      </nav>


      {requestsResource.error ? <p className={styles.error} role="alert">{english ? 'Requests could not be loaded. Check the connection and refresh.' : 'تعذّر تحميل الطلبات. تحقق من الاتصال ثم حدّث القائمة.'}</p> : null}
      {productsResource.error ? <p className={styles.error} role="alert">{english ? 'Product cards could not be loaded. Refresh and try again.' : 'تعذّر تحميل بطاقات الأصناف، جرب تحديث الصفحة.'}</p> : null}
      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
      {!requestsResource.isLoading ? <ProductRequestQueue
        requests={visibleRequests}
        lang={english ? 'en' : 'ar'}
        sortBy={requestSort}
        onSortByChange={setRequestSort}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        openRequest={openRequest}
        imageFor={resolveImageUrl}
        titleFor={(item) => item.type === 'modification'
          ? item.product?.name || item.resolved_product?.name || requestTitle(item)
          : requestTitle(item)}
        storeFor={(item) => item.store?.name || item.requester?.store?.name || ''}
        numberFor={(item) => item.number}
        dateFor={(item) => item.created_at ? new Intl.DateTimeFormat(english ? 'en' : 'ar-SY-u-nu-latn', { dateStyle: 'medium' }).format(new Date(item.created_at)) : ''}
        statusFor={(status) => statusLabel(status, english)}
        typeFor={reviewTypeText}
        summaryFor={(item) => item.type === 'addition'
          ? `${english ? 'Requested quantity' : 'الكمية المطلوبة'}: ${formatDigits(item.quantity)}`
          : (english ? 'Shared card edit request' : 'تعديل بيانات البطاقة المشتركة')}
        quantityForRow={(row) => row.type === 'modification'
          ? (english ? 'Shared card edit request' : 'تعديل بيانات البطاقة المشتركة')
          : row.quantity == null
            ? (english ? 'Manager estimate' : 'تقدير المدير')
            : `${english ? 'Requested quantity' : 'الكمية المطلوبة'}: ${formatDigits(row.quantity)}`}
        groupCountFor={(count) => formatDigits(count)}
        openRequestLabel={english ? 'Review Request' : 'مراجعة الطلب'}
        viewDetailsLabel={english ? 'Review Request' : 'مراجعة الطلب'}
        openOriginalLabel={openOriginalLabel}
        requestedLabel={english ? 'Requested quantity' : 'الكمية المطلوبة'}
        managerEstimateLabel={english ? 'Manager estimate' : 'تقدير المدير'}
        icons={{ ArrowUpDown, ExternalLink, Package, Store }}
        openStatusLabel={english ? 'Open requests' : 'الطلبات المفتوحة'}
        allStatusesLabel={english ? 'All statuses' : 'كل الحالات'}
        newestLabel={english ? 'Newest first' : 'الأحدث أولاً'}
        alphabeticalLabel={english ? 'Product Name (A–Z)' : 'اسم المنتج (أبجدي)'}
        sortLabel={english ? 'Sort requests' : 'ترتيب الطلبات'}
        statusLabel={english ? 'Request status' : 'حالة الطلبات'}
        emptyTitle={english ? 'No requests in this section' : 'لا توجد طلبات في هذا القسم'}
        emptyDescription={english ? 'New requests will appear here.' : 'ستظهر الطلبات الجديدة هنا بعد إرسالها من المواقع.'}
      /> : null}

      {(() => {
        const item = requests.find((requestItem) => requestItem.id === selectedRequestId);
        if (!item || item.type === 'restock') return null;
        const rejectOpen = Boolean(rejectTargets[`${item.id}:open`]);
        return <Modal isOpen onClose={() => setSelectedRequestId(null)} title={`${english ? 'Review Request' : 'مراجعة الطلب'} ${item.number}`} size="xl">
          <article className={styles.requestCard}>
            <header className={styles.cardHeader}>
              <div><h2>{requestTitle(item)}</h2><p>{item.number} · {item.store?.name} · {item.requester?.name}</p></div>
              <StatusBadge status={item.status} english={english} />
            </header>
            <div className={styles.cardBody}>
              {resolveImageUrl(item.proposal?.image || item.product?.image) ? <img className={styles.productImage} src={resolveImageUrl(item.proposal?.image || item.product?.image)} alt={requestTitle(item)} /> : <div className={styles.productImage} aria-hidden="true"><Package size={25} /></div>}
              <div className={styles.requestContent}>
                <div className={styles.requestFacts}><span>{item.type === 'addition' ? `${english ? 'Requested quantity' : 'الكمية المطلوبة'}: ${formatDigits(item.quantity)}` : (english ? 'Shared card edit request' : 'تعديل بيانات البطاقة المشتركة')}</span></div>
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
                  <h3>{english ? 'Impact on location stock' : 'أثر القرار على رصيد الموقع'}</h3>
                  {item.type === 'modification' ? <p>{english ? 'Editing the shared card does not change this location’s stock.' : 'تعديل البطاقة لا يغيّر رصيد الموقع.'}</p> : <>
                    <p>{linkTargets[item.id] ? reviewCopy.linkImpact : reviewCopy.approvalImpact}</p>
                    {linkTargets[item.id] && linkPreviews[item.id]?.loading ? <p role="status">{reviewCopy.loadingBalance}</p> : linkTargets[item.id] && (!linkPreviews[item.id] || linkPreviews[item.id].error) ? <p role="alert">{reviewCopy.previewError}</p> : <table><thead><tr><th scope="col">{english ? 'Location' : 'الموقع'}</th><th scope="col">{english ? 'Before' : 'قبل القرار'}</th><th scope="col">{english ? 'After' : 'بعد القرار'}</th></tr></thead><tbody><tr><th scope="row">{item.store.name}</th><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].before : item.preview_quantity)}</td><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].after : item.preview_quantity + item.quantity)}</td></tr></tbody></table>}
                  </>}
                </section> : null}
                {item.impact ? <p className={styles.impact}>{english ? `Balance at ${item.store.name}:` : `رصيد ${item.store.name}:`} {formatDigits(item.impact.before?.quantity ?? 0)} ← {formatDigits(item.impact.after?.quantity ?? 0)}</p> : null}
              </div>
            </div>
            {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
            {item.status === 'pending' ? <div className={styles.actions}>
              {item.type === 'addition' && !item.linked_product_id ? <Button size="sm" variant="outline" icon={Package} loading={busyId === item.id} disabled={busyId !== null || !linkTargets[item.id]} onClick={() => decide(item, 'link')}>{reviewCopy.linkButton}</Button> : null}
              <Button size="sm" icon={CheckIcon} loading={busyId === item.id} disabled={busyId !== null} onClick={() => decide(item, 'approve')}>{item.type === 'modification' ? reviewCopy.approveEdit : reviewCopy.approveAddition}</Button>
              {!rejectOpen ? <Button size="sm" variant="ghost" icon={XCircle} disabled={busyId !== null} onClick={() => setRejectTargets((current) => ({ ...current, [`${item.id}:open`]: true }))}>{reviewCopy.reject}</Button> : null}
              {rejectOpen ? <div className={styles.rejectAction}><input aria-label={`${reviewCopy.rejectionReason} ${item.number}`} value={rejectTargets[item.id] || ''} onChange={(event) => setRejectTargets((current) => ({ ...current, [item.id]: event.target.value }))} placeholder={reviewCopy.rejectionReason} /><Button size="sm" variant="danger" loading={busyId === item.id} disabled={busyId !== null || !rejectTargets[item.id]?.trim()} onClick={() => decide(item, 'reject')}>{reviewCopy.confirmReject}</Button></div> : null}
            </div> : null}
            {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <div className={styles.actions}><Button size="sm" variant="outline" icon={RefreshCw} loading={busyId === item.id} disabled={busyId !== null} onClick={() => retryScenePublication(item)}>{reviewCopy.retryScene}</Button></div> : null}
          </article>
        </Modal>;
      })()}

      <Modal isOpen={directOpen} onClose={closeDirect} title="إضافة بضاعة مباشرة إلى متجر الأونلاين" size="lg" closeOnBackdrop={!directBusy} footer={<div className={styles.modalFooter}><span>سيسجل القرار فورًا في رصيد متجر الأونلاين.</span><div><Button variant="ghost" onClick={closeDirect} disabled={directBusy}>إلغاء</Button><Button type="submit" form="online-direct-add" icon={CheckIcon} loading={directBusy}>إضافة واعتماد</Button></div></div>}>
        <form id="online-direct-add" className={styles.directForm} onSubmit={addDirectly}>
          <label>نوع البطاقة<select value={directMode} onChange={(event) => { setDirectMode(event.target.value); setDirectForm(INITIAL_DIRECT); }}><option value="existing">بطاقة معتمدة</option><option value="new">بطاقة جديدة</option></select></label>
          {directMode === 'existing' ? <label>الصنف<select required value={directForm.product_id} onChange={(event) => setDirectForm((current) => ({ ...current, product_id: event.target.value }))}><option value="">اختر بطاقة</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatCurrency(product.price)}</option>)}</select></label> : <>
            <label>اسم الصنف<input required maxLength={255} value={directForm.name} onChange={(event) => setDirectForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label>المادة والمواصفات<textarea required rows={3} value={directForm.details} onChange={(event) => setDirectForm((current) => ({ ...current, details: event.target.value }))} /></label>
            <label>السعر المعتمد<input required type="number" min="0" step="0.01" value={directForm.price} onChange={(event) => setDirectForm((current) => ({ ...current, price: event.target.value }))} /></label>
            <label className={styles.upload}><ImagePlus size={18} aria-hidden="true" />صورة البطاقة<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDirectImage(event.target.files?.[0] || null)} /></label>
          </>}
          <label>الكمية<input required type="number" min="1" step="1" value={directForm.quantity} onChange={(event) => setDirectForm((current) => ({ ...current, quantity: event.target.value }))} /></label>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}

function CheckIcon(props) {
  return <BadgeCheck {...props} />;
}
