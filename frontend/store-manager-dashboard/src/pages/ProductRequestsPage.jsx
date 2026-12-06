import { useMemo, useState } from 'react';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductRequestQueue from '../../../shared/ProductRequestQueue.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ProductRequestsPage.module.css';
import ProductRequestReviewDialog from '../../../shared/ProductRequestReviewDialog.jsx';
import { onlineLocationRows } from '../../../shared/productImpact.mjs';

const REVIEW_TYPES = ['addition', 'modification'];

// A reviewed gallery travels as multipart: the manifest as a JSON string plus `images[]`.
function reviewBody(payload) {
  if (!payload.gallery) return payload;
  const body = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'images') value.forEach((file) => body.append('images[]', file));
    else if (typeof value === 'boolean') body.append(key, value ? '1' : '0');
    else if (value !== undefined && value !== null) body.append(key, String(value));
  });
  return body;
}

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
  const [selectedRequestId, setSelectedRequestId] = useState(null);

  function openRequest(item) {
    setActionError('');
    setSelectedRequestId(item.id);
  }

  async function decide(item, payload) {
    setBusyId(item.id);
    setActionError('');

    try {
      await request('reviewProductRequest', item.id, reviewBody(payload));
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
      setActionError(error?.status === 409
        ? (english ? 'The product gallery changed during review. Close the request and open it again.' : 'تغيّر معرض الصنف أثناء المراجعة. أغلق الطلب وافتحه مجدداً.')
        : error?.status === 422
          ? (english ? 'Check the price, the photos, the rejection reason, or the selected card.' : 'راجع السعر أو الصور أو سبب الرفض أو البطاقة المختارة.')
          : (english ? 'The decision could not be saved. Refresh the list and try again.' : 'تعذّر حفظ القرار. حدّث القائمة وحاول مجددًا.'));
    } finally {
      setBusyId(null);
    }
  }

  // The reviewer adds a request scene into the proposed gallery before deciding.
  async function addSceneToGallery(item) {
    await request('addProductRequestSceneToGallery', item.id);
    await requestsResource.refresh();
  }

  async function retryScenePublication(item) {
    setBusyId(item.id);
    setActionError('');
    const payload = { decision: item.decision, approve_scene: true };
    if (item.decision === 'link') payload.linked_product_id = item.resolved_product?.id;

    try {
      const result = await request('reviewProductRequest', item.id, payload);
      const stillPending = [result?.request?.proposal?.gallery_publication?.status, result?.request?.proposal?.marketing_scene?.status].includes('approved_pending_publication');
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

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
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
          galleryReview
          onAddSceneToGallery={() => addSceneToGallery(item)}
          onClose={() => setSelectedRequestId(null)}
        />;
      })()}

    </div>
  );
}
