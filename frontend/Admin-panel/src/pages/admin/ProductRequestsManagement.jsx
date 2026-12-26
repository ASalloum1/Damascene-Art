import { useCallback, useEffect, useState } from 'react';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import ProductLoadFailure from '../../../../shared/ProductLoadFailure.jsx';
import ProductRequestQueue from '../../../../shared/ProductRequestQueue.jsx';
import RestockReviewLine from './RestockReviewLine.jsx';
import RestockPanel from '../../../../shared/RestockPanel.jsx';
import ProductRequestReviewDialog from '../../../../shared/ProductRequestReviewDialog.jsx';
import { adminLocationRows } from '../../../../shared/productImpact.mjs';
import { reviewRequestBody } from '../../../../shared/productGallery.mjs';
import { productFieldErrors } from '../../../../shared/productFieldErrors.js';
import { NO_PRODUCT_FILTERS } from '../../../../shared/productFilters.mjs';
import { lineNeedsDecision, openedRequest, requestFilters, requestList } from '../../../../shared/requestModel.mjs';
import { hasDraft } from '../../../../shared/staff-orders/useDraftNavigation.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import {
  addProductRequestSceneToGallery,
  describeApiError,
  fetchAdminCategories,
  fetchStockTransfers,
  fetchProductRequests,
  fetchProducts,
  reviewProductRequest,
} from '../../api/adminApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './ProductRequestsManagement.module.css';

export default function ProductRequestsManagementPage({ navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  // The error itself is kept, so its text follows the language without reloading.
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  // The address names the opened request, so Back closes it, and the bell and the work list of the home link to it.
  const opened = openedRequest(requests, navigationOptions);
  const openRequest = (item) => {
    setActionError('');
    onFilterChange({ requestId: item?.id, request: undefined });
  };
  const closeRequest = () => openRequest(null);
  const { requestClose, closeSaved } = useUnsavedChanges(true, closeRequest);
  // Each line of a restock request keeps its own draft; the page's marks say whether one is open.
  const closeRestock = () => (hasDraft() ? requestClose() : closeRequest());
  const showTransfer = (id) => onFilterChange({ ...NO_PRODUCT_FILTERS, tab: 'transfers', transfer: id });

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    // Without the category list the review falls back to the suggestion alone (#326).
    const categoryRequest = fetchAdminCategories(options).catch((error) => {
      if (!controller.signal.aborted) console.error('ProductRequestsManagementPage.load: categories failed', { status: error?.status });
      return null;
    });
    Promise.all([fetchProductRequests(options), fetchProducts(options), categoryRequest])
      .then(([requestData, productData, categoryData]) => {
        setRequests(requestData?.requests ?? []);
        setProducts(productData?.products ?? []);
        setCategories(categoryData?.categories ?? []);
        setHasLoaded(true);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ProductRequestsManagementPage.load: reviewer data failed', { status: error?.status, message: error?.message });
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  async function decide(item, payload) {
    setBusyId(item.id);
    setActionError('');
    try {
      // An edited proposal gallery travels as multipart, as in the store-manager reviewer.
      await reviewProductRequest(item.id, reviewRequestBody(payload));
      showToast({
        message: payload.decision === 'reject'
          ? (english ? 'Request rejected and the reason saved.' : 'رُفض الطلب مع حفظ السبب')
          : (english ? 'Request resolved and its effect recorded once.' : 'حُسم الطلب وسُجّل أثره مرة واحدة'),
        type: 'success',
      });
      closeSaved();
      reload();
    } catch (error) {
      const invalid = productFieldErrors(error, english);
      if (Object.keys(invalid).length) return invalid;
      console.error('ProductRequestsManagementPage.decide: review failed', { requestId: item.id, decision: payload.decision, status: error?.status, message: error?.message });
      setActionError(error?.status === 409
        ? (english ? 'The product gallery changed during review. Close the request and open it again.' : 'تغيّر معرض المنتج أثناء المراجعة. أغلق الطلب وافتحه مجدداً.')
        : error?.status === 422
        ? (english ? 'Check the price, the photos, the rejection reason, or the selected card.' : 'راجع السعر أو الصور أو سبب الرفض أو البطاقة المختارة.')
        : describeApiError(error, english ? 'The decision could not be saved.' : 'تعذّر حفظ القرار'));
    } finally {
      setBusyId(null);
    }
  }

  // The reviewer adds a request scene into the proposed gallery before deciding; the dialog then
  // shows it from the refreshed request.
  async function addSceneToGallery(item) {
    const result = await addProductRequestSceneToGallery(item.id);
    if (result?.request) setRequests((current) => current.map((request) => (request.id === item.id ? result.request : request)));
    else reload();
  }

  async function retryScenePublication(item) {
    setBusyId(item.id);
    setActionError('');
    const payload = { decision: item.decision, approve_scene: true };
    if (item.decision === 'link') payload.linked_product_id = item.resolved_product?.id;

    try {
      const result = await reviewProductRequest(item.id, payload);
      const stillPending = [result?.request?.proposal?.gallery_publication?.status, result?.request?.proposal?.marketing_scene?.status].includes('approved_pending_publication');
      showToast({
        message: stillPending ? (english ? 'The product was approved, but the scene could not be published. Retry once storage is back.' : 'تم اعتماد المنتج، لكن تعذّر نشر المشهد. أعد المحاولة عند عودة التخزين.') : (english ? 'The marketing scene was published.' : 'اكتمل نشر المشهد التسويقي.'),
        type: stillPending ? 'warning' : 'success',
      });
      closeSaved();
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

  const lang = english ? 'en' : 'ar';
  const refills = requestList(requests, requestFilters(navigationOptions), undefined, lang).items.filter((item) => item.type === 'restock');
  // The product to decide about next stands with its comparison open.
  const nextLine = opened?.lines?.find((line) => lineNeedsDecision(line) && line.status !== 'awaiting_purchase');

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      {loadError ? <ProductLoadFailure title={english ? 'Could not load product requests' : 'تعذّر تحميل طلبات المنتجات'} compact={hasLoaded} error={loadError} onRetry={reload} english={english} /> : null}
      {actionError && !opened ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {isLoading && !loadError && !hasLoaded ? <div className={styles.loading} role="status">{english ? 'Loading requests…' : 'جارٍ تحميل الطلبات…'}</div> : null}
      {hasLoaded ? <ProductRequestQueue
        requests={requests}
        lang={lang}
        query={navigationOptions}
        onFilterChange={onFilterChange}
        openId={opened?.id}
        onOpen={openRequest}
        imageFor={resolveImageUrl}
      /> : null}

      {opened?.type === 'restock' ? (
        <RestockPanel request={opened} list={refills} english={english} onSelect={openRequest} onClose={closeRestock}>
          {opened.lines?.map((line) => (
            <RestockReviewLine key={line.id} line={line} requesterName={storeDisplayName(opened.store, english)} english={english} startsOpen={line === nextLine}
              onReload={reload} onOpenTransfer={showTransfer} showToast={showToast} />
          ))}
        </RestockPanel>
      ) : opened ? (
        <ProductRequestReviewDialog
          key={opened.id}
          Modal={Modal}
          item={opened}
          english={english}
          products={products}
          categories={categories}
          imageFor={resolveImageUrl}
          loadLocationStock={(productId) => fetchStockTransfers().then((data) => adminLocationRows(data, productId))}
          busy={busyId !== null}
          error={actionError}
          onDecide={(payload) => decide(opened, payload)}
          onRetryScene={() => retryScenePublication(opened)}
          onAddSceneToGallery={() => addSceneToGallery(opened)}
          onClose={closeRequest}
        />
      ) : null}
    </div>
  );
}
