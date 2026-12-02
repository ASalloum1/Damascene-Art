import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, ClipboardList, ImagePlus, Package, Plus, RefreshCw, XCircle } from 'lucide-react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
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
  if (english) return ({ pending: 'Awaiting review', processing: 'In review', approved: 'Approved', linked: 'Linked', rejected: 'Rejected', mixed: 'Mixed status' })[status] || status;
  return ({ ...STATUS_LABELS, processing: 'قيد المراجعة', mixed: 'حالات متعددة' })[status] || status;
}

function statusVariant(status) {
  if (status === 'pending' || status === 'processing' || status === 'mixed') return 'warning';
  if (status === 'rejected') return 'danger';
  return 'success';
}

export default function ProductRequestsManagementPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const formatDigits = toLatinNum;
  const { showToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [section, setSection] = useState('addition');
  const [statusFilter, setStatusFilter] = useState('all');
  const [requestSort, setRequestSort] = useState('newest');
  const [drafts, setDrafts] = useState({});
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

  const visibleRequests = useMemo(() => requests
    .filter((item) => section === 'restock' ? item.type === 'restock' : item.type === section)
    .filter((item) => statusFilter === 'all' || (item.type === 'restock'
      ? item.lines?.some((line) => ['pending', 'processing'].includes(line.status))
      : ['pending', 'processing'].includes(item.status)))
    .toSorted((left, right) => {
      if (requestSort === 'name') {
        const nameFor = (item) => item.type === 'restock'
          ? item.lines?.[0]?.product?.name || ''
          : item.proposal?.name || item.product?.name || item.resolved_product?.name || '';
        return nameFor(left).localeCompare(nameFor(right), english ? 'en' : 'ar') || String(right.created_at).localeCompare(String(left.created_at));
      }
      return String(right.created_at).localeCompare(String(left.created_at));
    }), [english, requestSort, requests, section, statusFilter]);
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

      <nav className={styles.sections} aria-label={english ? 'Product requests' : 'طلبات المنتجات'}>
        <button type="button" aria-current={section === 'addition' ? 'page' : undefined} onClick={() => setSection('addition')}><Package size={18} />{english ? 'Additions' : 'طلبات الإضافة'}<span>{formatDigits(pendingRequestCounts.addition)}</span></button>
        <button type="button" aria-current={section === 'modification' ? 'page' : undefined} onClick={() => setSection('modification')}><ClipboardList size={18} />{english ? 'Card edits' : 'طلبات تعديل البطاقة'}<span>{formatDigits(pendingRequestCounts.modification)}</span></button>
        <button type="button" aria-current={section === 'restock' ? 'page' : undefined} onClick={() => setSection('restock')}><Package size={18} />{english ? 'Restock requests' : 'طلبات التعبئة'}<span>{formatDigits(requests.filter((item) => item.type === 'restock' && item.lines?.some((line) => ['pending', 'processing'].includes(line.status))).length)}</span></button>
      </nav>

      <div className={styles.requestFilters}>
        <label>{english ? 'Status' : 'الحالة'}<select aria-label={english ? 'Status' : 'الحالة'} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="open">{english ? 'Open requests' : 'المفتوحة'}</option><option value="all">{english ? 'All statuses' : 'كل الحالات'}</option></select></label>
        <label>{english ? 'Order' : 'الترتيب'}<select aria-label={english ? 'Order' : 'الترتيب'} value={requestSort} onChange={(event) => setRequestSort(event.target.value)}><option value="newest">{english ? 'Newest first' : 'الأحدث أولاً'}</option><option value="name">{english ? 'Product name A–Z' : 'اسم الصنف أبجدياً'}</option></select></label>
      </div>

      {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}
      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
      {!isLoading && visibleRequests.length === 0 ? <EmptyState icon={ClipboardList} title={english ? 'No requests in this section' : 'لا توجد طلبات في هذا القسم'} description={english ? 'New requests from locations will appear here.' : 'ستظهر الطلبات الجديدة هنا بعد إرسالها من المواقع.'} /> : null}

      {!isLoading && visibleRequests.length > 0 ? <div className={styles.requestList}>{visibleRequests.map((item) => {
        if (item.type === 'restock') {
          return <article className={styles.requestCard} key={item.id}>
            <div className={styles.cardHeader}><div><h2>{item.number}</h2><p>{item.store?.name} · {item.requester?.name} · {formatDigits(item.lines?.length ?? 0)} {english ? 'products' : 'أصناف'}</p></div><Badge text={statusText(item.status, english)} variant={statusVariant(item.status)} /></div>
            <div className={styles.cardBody}><div className={styles.requestContent}>
              <p>{english ? 'Read only. Restock decisions and fulfillment are handled in the review workflow.' : 'عرض فقط. حسم طلب التعبئة وتنفيذه يتمان في مسار المراجعة.'}</p>
              <div className={styles.restockLines}>{item.lines?.map((line) => {
                const name = line.product?.name || (english ? 'Product' : 'صنف');
                const image = resolveImageUrl(line.product?.image);
                return <div className={styles.restockLine} key={line.id}>
                  {image ? <img className={styles.productImage} src={image} alt={name} /> : <div className={styles.productImage} aria-hidden="true"><Package size={25} /></div>}
                  <div className={styles.requestContent}>
                    <div className={styles.requestFacts}><strong>{name}</strong><Badge text={statusText(line.status, english)} variant={statusVariant(line.status)} /></div>
                    <div className={styles.requestFacts}><span>{line.quantity == null ? (english ? 'Manager estimate' : 'تقدير المدير') : `${english ? 'Requested' : 'الكمية المطلوبة'}: ${formatDigits(line.quantity)}`}</span><span>{english ? 'Current balance' : 'الرصيد الحالي'}: <bdi dir="ltr">{formatDigits(line.current_balance ?? 0)}</bdi></span></div>
                    <p>{english ? 'No stock changed before review.' : 'لا يتغير الرصيد قبل المراجعة.'}</p>
                  </div>
                </div>;
              })}</div>
            </div></div>
          </article>;
        }
        const draft = draftFor(item);
        const imageUrl = resolveImageUrl(item.proposal?.image || item.product?.image);
        const rejectOpen = Boolean(rejectTargets[`${item.id}:open`]);
        return <article className={styles.requestCard} key={item.id}>
          <div className={styles.cardHeader}><div><h2>{requestTitle(item)}</h2><p>{item.number} · {item.store.name} · {item.requester.name}</p></div><Badge text={statusText(item.status, english)} variant={statusVariant(item.status)} /></div>
          <div className={styles.cardBody}>
            {imageUrl ? <img className={styles.productImage} src={imageUrl} alt={requestTitle(item)} /> : <div className={styles.productImage} aria-hidden="true"><Package size={25} /></div>}
            <div className={styles.requestContent}>
              <div className={styles.requestFacts}><span>{item.type === 'addition' ? `${english ? 'Requested quantity' : 'الكمية المطلوبة'}: ${formatDigits(item.quantity)}` : english ? 'Shared card edit request' : 'تعديل بيانات البطاقة المشتركة'}</span>{item.type === 'addition' ? <span>{english ? 'Location' : 'الموقع'}: {item.store.name}</span> : null}</div>
              {item.proposal?.marketing_scene?.preview_url ? (
                <div className={styles.sceneReview}>
                  <img src={resolveImageUrl(item.proposal.marketing_scene.preview_url)} alt={`المشهد التسويقي للطلب ${item.number}`} />
                  <label><input type="checkbox" aria-label={`اعتماد المشهد التسويقي ${item.number}`} checked={item.proposal.marketing_scene.status === 'approved_pending_publication' || Boolean(sceneApprovals[item.id])} disabled={item.proposal.marketing_scene.status !== 'pending'} onChange={(event) => setSceneApprovals((current) => ({ ...current, [item.id]: event.target.checked }))} />اعتماد المشهد وإضافته إلى معرض المنتج</label>
                </div>
              ) : null}
              {item.proposal?.marketing_scene?.status === 'approved' ? <p className={styles.sceneStatus}>أُضيف المشهد التسويقي إلى معرض المنتج.</p> : null}
              {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <p className={styles.sceneStatus}>اعتمد الطلب، لكن المشهد ينتظر النشر. بقيت صورته محفوظة للمحاولة مجدداً.</p> : null}
              {item.proposal?.marketing_scene?.status === 'not_approved' ? <p className={styles.sceneStatus}>لم يُعتمد المشهد التسويقي.</p> : null}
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
                      <tbody><tr><th scope="row">{item.store.name}</th><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].before : item.preview_quantity)}</td><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].after : item.preview_quantity + item.quantity)}</td></tr></tbody>
                    </table>}
                </>}
              </section> : null}
              {item.impact ? <p className={styles.impact}>{english ? `Balance at ${item.store.name}:` : `رصيد ${item.store.name}:`} {formatDigits(item.impact.before?.quantity ?? 0)} ← {formatDigits(item.impact.after?.quantity ?? 0)}</p> : null}
            </div>
          </div>
          {item.status === 'pending' ? <div className={styles.actions}>
            {item.type === 'addition' ? <Button size="sm" variant="outline" icon={Package} loading={busyId === item.id} disabled={busyId !== null || !linkTargets[item.id]} onClick={() => decide(item, 'link')}>ربط بالبطاقة المختارة</Button> : null}
            <Button size="sm" icon={BadgeCheck} loading={busyId === item.id} disabled={busyId !== null} onClick={() => decide(item, 'approve')}>{item.type === 'modification' ? 'اعتماد التعديل' : 'اعتماد الإضافة'}</Button>
            {!rejectOpen ? <Button size="sm" variant="ghost" icon={XCircle} disabled={busyId !== null} onClick={() => setRejectTargets((current) => ({ ...current, [`${item.id}:open`]: true }))}>رفض الطلب</Button> : null}
            {rejectOpen ? <div className={styles.rejectAction}><input aria-label={`سبب رفض ${item.number}`} value={rejectTargets[item.id] || ''} onChange={(event) => setRejectTargets((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="سبب الرفض" /><Button size="sm" variant="danger" loading={busyId === item.id} disabled={busyId !== null || !rejectTargets[item.id]?.trim()} onClick={() => decide(item, 'reject')}>تأكيد الرفض</Button></div> : null}
          </div> : null}
          {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <div className={styles.actions}><Button size="sm" variant="outline" icon={RefreshCw} loading={busyId === item.id} disabled={busyId !== null} onClick={() => retryScenePublication(item)}>إكمال نشر المشهد</Button></div> : null}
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
