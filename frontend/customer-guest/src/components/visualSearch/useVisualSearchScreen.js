// useVisualSearchScreen: the visual-search page's wiring (#252, design C with caption C1):
// useVisualSearch, the cancel toast, the product click and logging, and the slow notice.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../../context/apiContext.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useVisualSearch } from '../../hooks/useVisualSearch.js';
import { getVisualSearchCopy } from './visualSearchCopy.js';
import { useSlowFlag } from '../../hooks/useSlowFlag.js';
import { getVisualSearchPageCopy } from './visualSearchPageCopy.js';

const TOAST_DURATION_MS = 2500;
// #93 §1 case 4 sets a search at 7 s or less on local hardware (NFR-P02); past this the page says so.
const SLOW_SEARCH_MS = 6000;

export function useVisualSearchScreen({ onNavigate }) {
  const { setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = getVisualSearchCopy(preferences.language);
  const extra = getVisualSearchPageCopy(english);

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
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const cancelledMessage = copy.cancelled;
  const handleCancelToast = useCallback(() => showToast(cancelledMessage), [showToast, cancelledMessage]);
  const live = useVisualSearch({ onCancel: handleCancelToast });
  const { file, status, search, goToPage, reset, cancel, logClick } = live;
  const liveSlow = useSlowFlag(status === 'searching', SLOW_SEARCH_MS);

  const handleProductClick = useCallback((product, position, score) => {
    logClick(product, position, score);
    setSelectedProductId(product.id);
    onNavigate?.('product', { productId: product.id });
  }, [logClick, setSelectedProductId, onNavigate]);

  const handleRetry = useCallback(() => {
    if (file) search(file);
    else reset();
  }, [file, search, reset]);

  const handleTextSearch = useCallback(() => onNavigate?.('search'), [onNavigate]);
  const handleBack = useCallback(() => onNavigate?.('home'), [onNavigate]);
  // × while searching cancels (with the toast); anywhere else it only resets.
  const handleRemove = useCallback(() => {
    if (status === 'searching') cancel();
    else reset();
  }, [status, cancel, reset]);

  const view = {
    status: live.status,
    previewUrl: live.previewUrl,
    results: live.results,
    pagination: live.pagination,
    errorKind: live.errorKind,
    slow: liveSlow,
  };

  return {
    english,
    theme: preferences.theme,
    copy,
    extra,
    view,
    toastMessage,
    search,
    goToPage,
    reset,
    handleProductClick,
    handleRetry,
    handleTextSearch,
    handleBack,
    handleRemove,
  };
}
