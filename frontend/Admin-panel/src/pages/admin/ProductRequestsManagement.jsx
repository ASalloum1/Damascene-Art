import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, CircleCheck, ImagePlus, Plus, RefreshCw, Truck, X } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import ProductRequestQueue from '../../../../shared/ProductRequestQueue.jsx';
import RestockReviewLine from './RestockReviewLine.jsx';
import { RestockRequestFooter, RestockRequestHead } from '../../../../shared/RestockLineSummary.jsx';
import restockStyles from '../../../../shared/restockLine.module.css';
import ProductRequestReviewDialog from '../../../../shared/ProductRequestReviewDialog.jsx';
import { adminLocationRows } from '../../../../shared/productImpact.mjs';
import { moneyText } from '../../../../shared/productRequestLabels.js';
import {
  describeApiError,
  directAddProductRequest,
  fetchProductRequestLocations,
  fetchStockTransfers,
  fetchProductRequests,
  fetchProducts,
  reviewProductRequest,
} from '../../api/adminApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import styles from './ProductRequestsManagement.module.css';

const INITIAL_DIRECT = { store_id: '', product_id: '', name: '', details: '', price: '', quantity: '' };

export default function ProductRequestsManagementPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [section, setSection] = useState('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [requestSort, setRequestSort] = useState('newest');
  const hasLoadedRequests = useRef(false);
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
        setLoadError(describeApiError(error, english ? 'Product requests could not be loaded.' : 'تعذّر تحميل طلبات المنتجات'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [english, reloadKey]);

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
    setActionError('');
    setSelectedRequestId(item.id);
  }

  async function decide(item, payload) {
    setBusyId(item.id);
    setActionError('');
    try {
      await reviewProductRequest(item.id, payload);
      showToast({
        message: payload.decision === 'reject'
          ? (english ? 'Request rejected and the reason saved.' : 'رُفض الطلب مع حفظ السبب')
          : (english ? 'Request resolved and its effect recorded once.' : 'حُسم الطلب وسُجّل أثره مرة واحدة'),
        type: 'success',
      });
      setSelectedRequestId(null);
      reload();
    } catch (error) {
      console.error('ProductRequestsManagementPage.decide: review failed', { requestId: item.id, decision: payload.decision, status: error?.status, message: error?.message });
      setActionError(error?.status === 422
        ? (english ? 'Check the price, the rejection reason, or the selected card.' : 'راجع السعر أو سبب الرفض أو البطاقة المختارة.')
        : describeApiError(error, english ? 'The decision could not be saved.' : 'تعذّر حفظ القرار'));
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
        message: stillPending ? (english ? 'The product was approved, but the scene could not be published. Retry once storage is back.' : 'تم اعتماد المنتج، لكن تعذّر نشر المشهد. أعد المحاولة عند عودة التخزين.') : (english ? 'The marketing scene was published.' : 'اكتمل نشر المشهد التسويقي.'),
        type: stillPending ? 'warning' : 'success',
      });
      setSelectedRequestId(null);
      reload();
    } catch (error) {
      console.error('ProductRequestsManagementPage.retryScenePublication: retry failed', {
        requestId: item.id,
        status: error?.status,
      });
      setActionError((english ? 'The scene could not be published. Its image is saved for a retry.' : 'تعذّر إكمال نشر المشهد. بقيت صورته محفوظة للمحاولة مجدداً.'));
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
      showToast({ message: english ? 'The quantity was added to the selected location.' : 'أُضيفت الكمية إلى الموقع المختار', type: 'success' });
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
      setActionError(error?.status === 422
        ? (english ? 'Check the location, quantity, and card details.' : 'راجع الموقع والكمية وبيانات البطاقة.')
        : describeApiError(error, english ? 'The quantity could not be added.' : 'تعذّرت إضافة الكمية'));
    } finally {
      setDirectBusy(false);
    }
  }

  return (
      <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <HubActions>
        <Button variant="outline" icon={RefreshCw} onClick={reload} disabled={isLoading}>{english ? 'Refresh' : 'تحديث'}</Button>
        <Button icon={Plus} onClick={openDirectAdd} disabled={!locations.length}>{english ? 'Direct stock addition' : 'إضافة مباشرة'}</Button>
      </HubActions>

      {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}
      {actionError && !selectedRequestId ? <p className={styles.error} role="alert">{actionError}</p> : null}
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
        return <ProductRequestReviewDialog
          key={item.id}
          Modal={Modal}
          item={item}
          english={english}
          products={products}
          imageFor={resolveImageUrl}
          loadLocationStock={(productId) => fetchStockTransfers().then((data) => adminLocationRows(data, productId))}
          busy={busyId !== null}
          error={actionError}
          onDecide={(payload) => decide(item, payload)}
          onRetryScene={() => retryScenePublication(item)}
          onClose={closeRequest}
        />;
      })()}

      <Modal isOpen={directOpen} onClose={closeDirectAdd} title={english ? 'Add and approve stock for a location' : 'إضافة واعتماد بضاعة لموقع'} closeLabel={english ? 'Close' : 'إغلاق'} dir={english ? 'ltr' : 'rtl'} size="lg" closeOnBackdrop={!directBusy} footer={<div className={styles.modalFooter}><span>{english ? 'Immediate approval adds the quantity to the selected location only.' : 'الاعتماد الفوري يضيف الكمية للموقع المختار فقط.'}</span><div><Button variant="ghost" onClick={closeDirectAdd} disabled={directBusy}>{english ? 'Cancel' : 'إلغاء'}</Button><Button type="submit" form="admin-direct-add" icon={BadgeCheck} loading={directBusy}>{english ? 'Add and approve' : 'إضافة واعتماد'}</Button></div></div>}>
        <form id="admin-direct-add" className={styles.directForm} onSubmit={addDirectly}>
          <label>{english ? 'Location' : 'الموقع'}<select required value={directForm.store_id} onChange={(event) => setDirectForm((current) => ({ ...current, store_id: event.target.value }))}><option value="">{english ? 'Choose a store or the warehouse' : 'اختر متجرًا أو مستودعًا'}</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}{location.kind === 'warehouse' ? (english ? ' · Warehouse' : ' · مستودع') : ''}</option>)}</select></label>
          <label>{english ? 'Card type' : 'نوع البطاقة'}<select value={directMode} onChange={(event) => { setDirectMode(event.target.value); setDirectForm((current) => ({ ...INITIAL_DIRECT, store_id: current.store_id })); }}><option value="existing">{english ? 'Approved card' : 'بطاقة معتمدة'}</option><option value="new">{english ? 'New card' : 'بطاقة جديدة'}</option></select></label>
          {directMode === 'existing' ? <label className={styles.wideField}>{english ? 'Product' : 'الصنف'}<select required value={directForm.product_id} onChange={(event) => setDirectForm((current) => ({ ...current, product_id: event.target.value }))}><option value="">{english ? 'Choose a card' : 'اختر بطاقة'}</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {moneyText(product.price, english)}</option>)}</select></label> : <>
            <label>{english ? 'Product name' : 'اسم الصنف'}<input required maxLength={255} value={directForm.name} onChange={(event) => setDirectForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label>{english ? 'Approved price' : 'السعر المعتمد'}<input required type="number" min="0" step="0.01" value={directForm.price} onChange={(event) => setDirectForm((current) => ({ ...current, price: event.target.value }))} /></label>
            <label className={styles.wideField}>{english ? 'Material and specifications' : 'المادة والمواصفات'}<textarea required rows={3} value={directForm.details} onChange={(event) => setDirectForm((current) => ({ ...current, details: event.target.value }))} /></label>
            <label className={`${styles.upload} ${styles.wideField}`}><ImagePlus size={18} aria-hidden="true" />{english ? 'Card photo' : 'صورة البطاقة'}<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDirectImage(event.target.files?.[0] || null)} /></label>
          </>}
          <label>{english ? 'Quantity' : 'الكمية'}<input required type="number" min="1" step="1" value={directForm.quantity} onChange={(event) => setDirectForm((current) => ({ ...current, quantity: event.target.value }))} /></label>
          {actionError ? <p className={`${styles.error} ${styles.wideField}`} role="alert">{actionError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
