import { useMemo, useState } from 'react';
import { BadgeCheck, ImagePlus, Package, Plus, RefreshCw, XCircle } from 'lucide-react';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductRequestQueue from '../../../shared/ProductRequestQueue.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { HubActions } from '../../../shared/ProductsHubChrome.jsx';
import styles from './ProductRequestsPage.module.css';
import ProductRequestReviewDialog from '../../../shared/ProductRequestReviewDialog.jsx';
import { onlineLocationRows } from '../../../shared/productImpact.mjs';
import { moneyText } from '../../../shared/productRequestLabels.js';

const REVIEW_TYPES = ['addition', 'modification'];
const INITIAL_DIRECT = { product_id: '', name: '', details: '', price: '', quantity: '' };

export default function ProductRequestsPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const requestsResource = useStoreResource('productRequests');
  const productsResource = useStoreResource('products');
  const requests = useMemo(() => requestsResource.data?.requests ?? [], [requestsResource.data]);
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const [section, setSection] = useState('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [requestSort, setRequestSort] = useState('newest');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [directOpen, setDirectOpen] = useState(false);
  const [directMode, setDirectMode] = useState('existing');
  const [directForm, setDirectForm] = useState(INITIAL_DIRECT);
  const [directImage, setDirectImage] = useState(null);
  const [directBusy, setDirectBusy] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState(null);

  function openRequest(item) {
    setActionError('');
    setSelectedRequestId(item.id);
  }

  async function decide(item, payload) {
    setBusyId(item.id);
    setActionError('');

    try {
      await request('reviewProductRequest', item.id, payload);
      showToast({
        message: payload.decision === 'reject'
          ? (english ? 'Request rejected and the reason saved.' : 'رُفض الطلب مع حفظ السبب')
          : (english ? 'Request resolved and its effect recorded once.' : 'حُسم الطلب وسُجّل أثره مرة واحدة'),
        type: 'success',
      });
      setSelectedRequestId(null);
      requestsResource.refresh();
      productsResource.refresh();
    } catch (error) {
      console.error('ProductRequestsPage.decide: review action failed', {
        requestId: item.id,
        decision: payload.decision,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 422
        ? (english ? 'Check the price, the rejection reason, or the selected card.' : 'راجع السعر أو سبب الرفض أو البطاقة المختارة.')
        : (english ? 'The decision could not be saved. Refresh the list and try again.' : 'تعذّر حفظ القرار. حدّث القائمة وحاول مجددًا.'));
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
        message: stillPending ? (english ? 'The product was approved, but the scene could not be published. Retry once storage is back.' : 'تم اعتماد المنتج، لكن تعذّر نشر المشهد. أعد المحاولة عند عودة التخزين.') : (english ? 'The marketing scene was published.' : 'اكتمل نشر المشهد التسويقي.'),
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
      setActionError((english ? 'The scene could not be published. Its image is saved for a retry.' : 'تعذّر إكمال نشر المشهد. بقيت صورته محفوظة للمحاولة مجدداً.'));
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

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <HubActions>
        <Button variant="outline" icon={RefreshCw} onClick={requestsResource.refresh} disabled={requestsResource.isLoading}>{english ? 'Refresh' : 'تحديث'}</Button>
        <Button icon={Plus} onClick={() => { setDirectForm(INITIAL_DIRECT); setDirectMode('existing'); setDirectOpen(true); }}>{english ? 'Direct stock addition' : 'إضافة مباشرة للأونلاين'}</Button>
      </HubActions>

      {requestsResource.error ? <p className={styles.error} role="alert">{english ? 'Requests could not be loaded. Check the connection and refresh.' : 'تعذّر تحميل الطلبات. تحقق من الاتصال ثم حدّث القائمة.'}</p> : null}
      {productsResource.error ? <p className={styles.error} role="alert">{english ? 'Product cards could not be loaded. Refresh and try again.' : 'تعذّر تحميل بطاقات الأصناف، جرب تحديث الصفحة.'}</p> : null}
      {actionError && !selectedRequestId ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests...' : 'جاري تحميل الطلبات...'}</div> : null}
      {!requestsResource.isLoading ? <ProductRequestQueue
        requests={requests}
        types={REVIEW_TYPES}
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
        const item = requests.find((requestItem) => requestItem.id === selectedRequestId);
        if (!item || item.type === 'restock') return null;
        return <ProductRequestReviewDialog
          key={item.id}
          Modal={Modal}
          item={item}
          english={english}
          theme={preferences.theme}
          products={products}
          imageFor={resolveImageUrl}
          loadLocationStock={(productId) => request('locationStock', productId).then(onlineLocationRows)}
          busy={busyId !== null}
          error={actionError}
          onDecide={(payload) => decide(item, payload)}
          onRetryScene={() => retryScenePublication(item)}
          onClose={() => setSelectedRequestId(null)}
        />;
      })()}

      <Modal isOpen={directOpen} onClose={closeDirect} title="إضافة بضاعة مباشرة إلى متجر الأونلاين" size="lg" closeOnBackdrop={!directBusy} footer={<div className={styles.modalFooter}><span>سيسجل القرار فورًا في رصيد متجر الأونلاين.</span><div><Button variant="ghost" onClick={closeDirect} disabled={directBusy}>إلغاء</Button><Button type="submit" form="online-direct-add" icon={CheckIcon} loading={directBusy}>إضافة واعتماد</Button></div></div>}>
        <form id="online-direct-add" className={styles.directForm} onSubmit={addDirectly}>
          <label>نوع البطاقة<select value={directMode} onChange={(event) => { setDirectMode(event.target.value); setDirectForm(INITIAL_DIRECT); }}><option value="existing">بطاقة معتمدة</option><option value="new">بطاقة جديدة</option></select></label>
          {directMode === 'existing' ? <label>الصنف<select required value={directForm.product_id} onChange={(event) => setDirectForm((current) => ({ ...current, product_id: event.target.value }))}><option value="">اختر بطاقة</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {moneyText(product.price, english)}</option>)}</select></label> : <>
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
