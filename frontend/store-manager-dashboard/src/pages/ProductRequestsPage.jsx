import { useMemo, useRef, useState } from 'react';
import { BadgeCheck, ClipboardList, ImagePlus, Package, Plus, RefreshCw, XCircle } from 'lucide-react';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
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
  const [actionError, setActionError] = useState('');
  const [directOpen, setDirectOpen] = useState(false);
  const [directMode, setDirectMode] = useState('existing');
  const [directForm, setDirectForm] = useState(INITIAL_DIRECT);
  const [directImage, setDirectImage] = useState(null);
  const [directBusy, setDirectBusy] = useState(false);

  const visibleRequests = useMemo(() => requests
    .filter((item) => item.type === section)
    .filter((item) => statusFilter === 'all' || ['pending', 'processing'].includes(item.status))
    .toSorted((left, right) => requestSort === 'name'
      ? (left.proposal?.name || left.product?.name || left.resolved_product?.name || '').localeCompare(right.proposal?.name || right.product?.name || right.resolved_product?.name || '', english ? 'en' : 'ar') || String(right.created_at).localeCompare(String(left.created_at))
      : String(right.created_at).localeCompare(String(left.created_at))), [english, requestSort, requests, section, statusFilter]);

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

      <nav className={styles.sections} aria-label={english ? 'Product requests' : 'طلبات المنتجات'}>
        <button type="button" aria-current={section === 'addition' ? 'page' : undefined} onClick={() => setSection('addition')}><Package size={18} />{english ? 'Additions' : 'طلبات الإضافة'}<span>{formatDigits(requests.filter((item) => item.type === 'addition' && item.status === 'pending').length)}</span></button>
        <button type="button" aria-current={section === 'modification' ? 'page' : undefined} onClick={() => setSection('modification')}><ClipboardList size={18} />{english ? 'Card edits' : 'طلبات تعديل البطاقة'}<span>{formatDigits(requests.filter((item) => item.type === 'modification' && item.status === 'pending').length)}</span></button>
      </nav>

      <div className={styles.requestFilters}>
        <label>{english ? 'Status' : 'الحالة'}<select aria-label={english ? 'Status' : 'الحالة'} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="open">{english ? 'Open requests' : 'المفتوحة'}</option><option value="all">{english ? 'All statuses' : 'كل الحالات'}</option></select></label>
        <label>{english ? 'Order' : 'الترتيب'}<select aria-label={english ? 'Order' : 'الترتيب'} value={requestSort} onChange={(event) => setRequestSort(event.target.value)}><option value="newest">{english ? 'Newest first' : 'الأحدث أولاً'}</option><option value="name">{english ? 'Product name A–Z' : 'اسم الصنف أبجدياً'}</option></select></label>
      </div>

      {requestsResource.error ? <p className={styles.error} role="alert">{english ? 'Requests could not be loaded. Check the connection and refresh.' : 'تعذّر تحميل الطلبات. تحقق من الاتصال ثم حدّث القائمة.'}</p> : null}
      {productsResource.error ? <p className={styles.error} role="alert">{english ? 'Product cards could not be loaded. Refresh and try again.' : 'تعذّر تحميل بطاقات الأصناف، جرب تحديث الصفحة.'}</p> : null}
      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
      {!requestsResource.isLoading && visibleRequests.length === 0 ? <EmptyState icon={ClipboardList} title={english ? 'No requests in this section' : 'لا توجد طلبات في هذا القسم'} description={english ? 'New requests will appear here.' : 'ستظهر الطلبات الجديدة هنا بعد إرسالها من المواقع.'} /> : null}

      {!requestsResource.isLoading && visibleRequests.length > 0 ? (
        <div className={styles.requestList}>
          {visibleRequests.map((item) => {
            const draft = draftFor(item);
            const imageUrl = resolveImageUrl(item.proposal?.image || item.product?.image);
            const rejectOpen = Boolean(rejectTargets[`${item.id}:open`]);
            return (
              <article className={styles.requestCard} key={item.id}>
                <div className={styles.cardHeader}>
                  <div><h2>{requestTitle(item)}</h2><p>{item.number} · {item.store.name} · {item.requester.name}</p></div>
                  <StatusBadge status={item.status} english={english} />
                </div>
                <div className={styles.cardBody}>
                  {imageUrl ? <img className={styles.productImage} src={imageUrl} alt={requestTitle(item)} /> : <div className={styles.productImage} aria-hidden="true"><Package size={25} /></div>}
                  <div className={styles.requestContent}>
                    <div className={styles.requestFacts}>
                      <span>{item.type === 'addition' ? `${english ? 'Requested quantity' : 'الكمية المطلوبة'}: ${formatDigits(item.quantity)}` : english ? 'Shared card edit request' : 'تعديل بيانات البطاقة المشتركة'}</span>
                    </div>
                    {item.proposal?.marketing_scene?.preview_url ? (
                      <div className={styles.sceneReview}>
                        <img src={resolveImageUrl(item.proposal.marketing_scene.preview_url)} alt={`المشهد التسويقي للطلب ${item.number}`} />
                        <label><input type="checkbox" aria-label={`اعتماد المشهد التسويقي ${item.number}`} checked={item.proposal.marketing_scene.status === 'approved_pending_publication' || Boolean(sceneApprovals[item.id])} disabled={item.proposal.marketing_scene.status !== 'pending'} onChange={(event) => setSceneApprovals((current) => ({ ...current, [item.id]: event.target.checked }))} />اعتماد المشهد وإضافته إلى معرض المنتج</label>
                      </div>
                    ) : null}
                    {item.proposal?.marketing_scene?.status === 'approved' ? <p className={styles.sceneStatus}>أُضيف المشهد التسويقي إلى معرض المنتج.</p> : null}
                    {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <p className={styles.sceneStatus}>اعتمد الطلب، لكن المشهد ينتظر النشر. بقيت صورته محفوظة للمحاولة مجدداً.</p> : null}
                    {item.proposal?.marketing_scene?.status === 'not_approved' ? <p className={styles.sceneStatus}>لم يُعتمد المشهد التسويقي.</p> : null}
                    {item.status === 'pending' ? (
                      <div className={styles.reviewFields}>
                        {(item.type === 'modification' || !item.product) ? <>
                          <label>اسم البطاقة<input aria-label={`اسم البطاقة ${item.number}`} value={draft.name} onChange={(event) => updateDraft(item, 'name', event.target.value)} /></label>
                          <label>السعر المعتمد<input aria-label={`السعر المعتمد ${item.number}`} type="number" min="0" step="0.01" value={draft.price} onChange={(event) => updateDraft(item, 'price', event.target.value)} /></label>
                          <label className={styles.wideField}>المواصفات<textarea aria-label={`المواصفات ${item.number}`} rows={2} value={draft.details} onChange={(event) => updateDraft(item, 'details', event.target.value)} /></label>
                        </> : null}
                        {item.type === 'addition' ? <label className={styles.wideField}>ربط ببطاقة موجودة<select aria-label={`بطاقة الربط ${item.number}`} value={linkTargets[item.id] || ''} onChange={(event) => selectLink(item, event.target.value)}><option value="">اختر بطاقة عند وجود تكرار</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatCurrency(product.price)}</option>)}</select></label> : null}
                      </div>
                    ) : null}
                    {item.status !== 'pending' ? (
                      <div className={styles.resolution} role="status">
                        {item.status === 'rejected' ? <XCircle size={18} /> : <BadgeCheck size={18} />}
                        <span>حسمه {item.reviewer?.name || 'مراجع'}{item.resolved_product ? ` · البطاقة: ${item.resolved_product.name}` : ''}{item.rejection_reason ? ` · السبب: ${item.rejection_reason}` : ''}</span>
                      </div>
                    ) : null}
                    {item.status === 'pending' ? <section className={styles.impactPreview} aria-label={english ? `Decision impact ${item.number}` : `أثر القرار ${item.number}`}>
                <h3>{english ? 'Impact on location stock' : 'أثر القرار على رصيد الموقع'}</h3>
                {item.type === 'modification' ? <p>{english ? 'Editing the shared card does not change this location’s stock.' : 'تعديل البطاقة لا يغيّر رصيد الموقع.'}</p> : <>
                  <p>معاينة {linkTargets[item.id] ? 'عند الربط بالبطاقة المختارة' : 'عند اعتماد الإضافة'}، قد يتغير الرصيد قبل تثبيت القرار.</p>
                  {linkTargets[item.id] && linkPreviews[item.id]?.loading ? <p role="status">جاري تحميل الرصيد...</p> : linkTargets[item.id] && (!linkPreviews[item.id] || linkPreviews[item.id].error) ? <p role="alert">تعذّرت معاينة الرصيد. أعد اختيار البطاقة للمحاولة مجددًا.</p> :
                    <table><thead><tr><th scope="col">{english ? 'Location' : 'الموقع'}</th><th scope="col">{english ? 'Before' : 'قبل القرار'}</th><th scope="col">{english ? 'After' : 'بعد القرار'}</th></tr></thead>
                      <tbody><tr><th scope="row">{item.store.name}</th><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].before : item.preview_quantity)}</td><td>{formatDigits(linkTargets[item.id] ? linkPreviews[item.id].after : item.preview_quantity + item.quantity)}</td></tr></tbody>
                    </table>}
                </>}
              </section> : null}
              {item.impact ? <p className={styles.impact}>{english ? `Balance at ${item.store.name}:` : `الرصيد في ${item.store.name}:`} {formatDigits(item.impact.before?.quantity ?? 0)} ← {formatDigits(item.impact.after?.quantity ?? 0)}</p> : null}
                  </div>
                </div>
                {item.status === 'pending' ? (
                  <div className={styles.actions}>
                    {item.type === 'addition' && !item.linked_product_id ? <Button size="sm" variant="outline" icon={Package} loading={busyId === item.id} disabled={busyId !== null || !linkTargets[item.id]} onClick={() => decide(item, 'link')}>ربط بالبطاقة المختارة</Button> : null}
                    <Button size="sm" icon={CheckIcon} loading={busyId === item.id} disabled={busyId !== null} onClick={() => decide(item, 'approve')}>{item.type === 'modification' ? 'اعتماد التعديل' : 'اعتماد الإضافة'}</Button>
                    {!rejectOpen ? <Button size="sm" variant="ghost" icon={XCircle} disabled={busyId !== null} onClick={() => setRejectTargets((current) => ({ ...current, [`${item.id}:open`]: true }))}>رفض الطلب</Button> : null}
                    {rejectOpen ? <div className={styles.rejectAction}><input aria-label={`سبب رفض ${item.number}`} value={rejectTargets[item.id] || ''} onChange={(event) => setRejectTargets((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="سبب الرفض" /><Button size="sm" variant="danger" loading={busyId === item.id} disabled={busyId !== null || !rejectTargets[item.id]?.trim()} onClick={() => decide(item, 'reject')}>تأكيد الرفض</Button></div> : null}
                  </div>
                ) : null}
                {item.proposal?.marketing_scene?.status === 'approved_pending_publication' ? <div className={styles.actions}><Button size="sm" variant="outline" icon={RefreshCw} loading={busyId === item.id} disabled={busyId !== null} onClick={() => retryScenePublication(item)}>إكمال نشر المشهد</Button></div> : null}
              </article>
            );
          })}
        </div>
      ) : null}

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
