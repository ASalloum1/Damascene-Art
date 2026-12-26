import { useMemo, useState } from 'react';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductLoadFailure from '../../../shared/ProductLoadFailure.jsx';
import ProductRequestQueue from '../../../shared/ProductRequestQueue.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ProductRequestsPage.module.css';
import ProductRequestReviewDialog from '../../../shared/ProductRequestReviewDialog.jsx';
import { onlineLocationRows } from '../../../shared/productImpact.mjs';
import { reviewRequestBody } from '../../../shared/productGallery.mjs';
import { productFieldErrors } from '../../../shared/productFieldErrors.js';
import { requestFilters } from '../../../shared/productFilters.mjs';
import { parsePositiveIntParam } from '../../../shared/staffRouter.mjs';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';

const REVIEW_TYPES = ['addition', 'modification'];

export default function ProductRequestsPage({ navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const requestsResource = useStoreResource('productRequests');
  const productsResource = useStoreResource('products');
  const requests = useMemo(() => requestsResource.data?.requests ?? [], [requestsResource.data]);
  const products = useMemo(() => productsResource.data?.products ?? [], [productsResource.data]);
  const categories = useMemo(() => productsResource.data?.categories ?? [], [productsResource.data]);
  const filters = requestFilters(navigationOptions, REVIEW_TYPES);
  const [requestSort, setRequestSort] = useState('newest');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [pressedId, setSelectedRequestId] = useState(null);
  // A link from the home names its request.
  const selectedRequestId = pressedId ?? parsePositiveIntParam(navigationOptions.requestId);

  function closeRequest() {
    setSelectedRequestId(null);
    if (navigationOptions.requestId) onFilterChange({ requestId: undefined });
  }
  const { closeSaved } = useUnsavedChanges(true, closeRequest);

  function openRequest(item) {
    setActionError('');
    setSelectedRequestId(item.id);
  }

  async function decide(item, payload) {
    setBusyId(item.id);
    setActionError('');

    try {
      await request('reviewProductRequest', item.id, reviewRequestBody(payload));
      showToast({
        message: payload.decision === 'reject'
          ? (english ? 'Request rejected and the reason saved.' : 'رُفض الطلب مع حفظ السبب')
          : (english ? 'Request resolved and its effect recorded once.' : 'حُسم الطلب وسُجّل أثره مرة واحدة'),
        type: 'success',
      });
      closeSaved();
      requestsResource.refresh();
      productsResource.refresh();
    } catch (error) {
      const invalid = productFieldErrors(error, english);
      if (Object.keys(invalid).length) return invalid;
      console.error('ProductRequestsPage.decide: review action failed', {
        requestId: item.id,
        decision: payload.decision,
        status: error?.status,
        message: error?.message,
      });
      setActionError(error?.status === 409
        ? (english ? 'The product gallery changed during review. Close the request and open it again.' : 'تغيّر معرض المنتج أثناء المراجعة. أغلق الطلب وافتحه مجدداً.')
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
      closeSaved();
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
      {requestsResource.error ? (
        <ProductLoadFailure title={english ? 'Could not load product requests' : 'تعذّر تحميل طلبات المنتجات'} compact={Boolean(requestsResource.data)} error={requestsResource.error} onRetry={requestsResource.refresh} english={english} />
      ) : null}
      {productsResource.error ? (
        <ProductLoadFailure title={english ? 'Could not load product cards' : 'تعذّر تحميل بطاقات المنتجات'} compact error={productsResource.error} onRetry={productsResource.refresh} english={english} />
      ) : null}
      {actionError && !selectedRequestId ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {requestsResource.isLoading ? <div className={styles.loading} role="status">{english ? 'Loading requests…' : 'جارٍ تحميل الطلبات…'}</div> : null}
      {requestsResource.data ? <ProductRequestQueue
        requests={requests}
        types={REVIEW_TYPES}
        lang={english ? 'en' : 'ar'}
        typeFilter={filters.type}
        statusFilter={filters.status}
        onFilterChange={onFilterChange}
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
          categories={categories}
          imageFor={resolveImageUrl}
          loadLocationStock={(productId) => request('locationStock', productId).then(onlineLocationRows)}
          busy={busyId !== null}
          error={actionError}
          onDecide={(payload) => decide(item, payload)}
          onRetryScene={() => retryScenePublication(item)}
          onAddSceneToGallery={() => addSceneToGallery(item)}
          onClose={closeRequest}
        />;
      })()}

    </div>
  );
}
