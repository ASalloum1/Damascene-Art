import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useVisualSearch } from '../hooks/useVisualSearch.js';
import { getVisualSearchCopy } from '../components/visualSearch/visualSearchCopy.js';
import ImageDropZone from '../components/visualSearch/ImageDropZone.jsx';
import QueryImagePreview from '../components/visualSearch/QueryImagePreview.jsx';
import ResultsGrid from '../components/visualSearch/ResultsGrid.jsx';
import { createVariantPage } from '../prototype/createVariantPage.jsx';
import styles from './VisualSearchPage.module.css';

const TOAST_DURATION_MS = 2500;

// Variant A: the current page, unchanged (#252 prototype).
function VisualSearchPageA({ onNavigate }) {
  const { setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const copy = getVisualSearchCopy(preferences.language);
  const cancelledMessage = copy.cancelled;

  const [toastMessage, setToastMessage] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, TOAST_DURATION_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleCancelToast = useCallback(() => {
    showToast(cancelledMessage);
  }, [showToast, cancelledMessage]);

  const {
    file,
    previewUrl,
    status,
    results,
    pagination,
    errorKind,
    search,
    goToPage,
    reset,
    cancel,
    logClick,
  } = useVisualSearch({ onCancel: handleCancelToast });

  const handleFileSelected = useCallback(
    (newFile) => {
      search(newFile);
    },
    [search]
  );

  // The hook's internal search() already aborts the prior in-flight
  // controller (see useVisualSearch.js:114-116), so no explicit cancel
  // here. Calling cancel() first would flicker through 'idle' and
  // wrongly fire the toast.
  const handleNewFileDuringSearch = useCallback(
    (newFile) => {
      search(newFile);
    },
    [search]
  );

  const handlePageChange = useCallback(
    (page) => {
      goToPage(page);
    },
    [goToPage]
  );

  const handleProductClick = useCallback(
    (product, position, score) => {
      logClick(product, position, score);
      setSelectedProductId(product.id);
      onNavigate?.('product', { productId: product.id });
    },
    [logClick, setSelectedProductId, onNavigate]
  );

  const handleRetry = useCallback(() => {
    if (file) {
      search(file);
    } else {
      reset();
    }
  }, [file, search, reset]);

  const handleTextSearchFallback = useCallback(() => {
    onNavigate?.('search');
  }, [onNavigate]);

  // × button handler. The split: cancel() during searching (fires the
  // toast via onCancel); reset() everywhere else (no toast, no abort to
  // perform). Calling cancel() outside 'searching' would surface a
  // misleading "search cancelled" toast with nothing actually canceling.
  const handleResetFromPreview = useCallback(() => {
    if (status === 'searching') {
      cancel();
    } else {
      reset();
    }
  }, [status, cancel, reset]);

  const handleChooseAnother = useCallback(() => {
    reset();
  }, [reset]);

  const handleBack = useCallback(() => {
    onNavigate?.('home');
  }, [onNavigate]);

  const columnsClassName =
    status === 'idle'
      ? styles.columns
      : `${styles.columns} ${styles.columnsWithResults}`;

  return (
    <div
      className={styles.page}
      lang={copy.lang}
      dir={copy.dir}
      data-auth-theme={preferences.theme}
    >
      <div className={styles.container}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.backLink}
            onClick={handleBack}
          >
            {copy.dir === 'rtl' ? (
              <ArrowRight size={16} aria-hidden="true" />
            ) : (
              <ArrowLeft size={16} aria-hidden="true" />
            )}
            <span>{copy.back}</span>
          </button>
          <h1 className={styles.title}>{copy.title}</h1>
        </header>

        <div className={columnsClassName}>
          <section
            className={styles.previewColumn}
            aria-label={copy.uploadRegion}
          >
            {status === 'idle' ? (
              <ImageDropZone onFileSelected={handleFileSelected} copy={copy} />
            ) : (
              <QueryImagePreview
                copy={copy}
                previewUrl={previewUrl}
                isSearching={status === 'searching'}
                onFileSelected={handleNewFileDuringSearch}
                onReset={handleResetFromPreview}
              />
            )}
          </section>

          {status !== 'idle' ? (
            <section className={styles.resultsColumn}>
              <ResultsGrid
                status={status}
                results={results}
                pagination={pagination}
                errorKind={errorKind}
                copy={copy}
                onProductClick={handleProductClick}
                onPageChange={handlePageChange}
                onRetry={handleRetry}
                onChooseAnother={handleChooseAnother}
                onTextSearchFallback={handleTextSearchFallback}
              />
            </section>
          ) : null}
        </div>
      </div>

      {toastMessage ? (
        <div className={styles.toast} role="status" aria-live="polite">
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}

// PROTOTYPE ONLY (#252): ?variant=A|B|C picks the design; the switcher shows in development.
const VISUAL_SEARCH_STATES = ['loading', 'slow', 'empty', 'unavailable', 'limit', 'error'];
const VisualSearchVariants = createVariantPage('visual-search', [
  { key: 'A', name: { ar: 'العمودان الحاليان', en: 'Current two columns' }, Component: VisualSearchPageA },
  { key: 'B', name: { ar: 'شريط العدسة', en: 'Lens bar' }, Component: lazy(() => import('./prototype-252/visual-search/VisualSearchB.jsx')) },
  { key: 'C', name: { ar: 'المقارنة', en: 'Side by side' }, Component: lazy(() => import('./prototype-252/visual-search/VisualSearchC.jsx')) },
], { states: VISUAL_SEARCH_STATES });

export default function VisualSearchPage(props) {
  return <VisualSearchVariants {...props} />;
}
