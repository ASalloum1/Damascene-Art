// PROTOTYPE ONLY (#252): the visual-search page's wiring for variants B and C. The same
// hook and handlers as VisualSearchPage.jsx (variant A), plus the slow notice and the
// owner's forced ?state= views. Only the forced views use stand-in data: a real catalog
// photo as the query and canned outcomes, marked on screen by ForcedStateRibbon.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { useAuthPreferences } from '../../../../../shared/authPreferencesContext.js';
import { useVisualSearch } from '../../../hooks/useVisualSearch.js';
import { getVisualSearchCopy } from '../../../components/visualSearch/visualSearchCopy.js';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useSlowFlag } from '../shared/useSlowFlag.js';
import { useStandInPhoto } from '../shared/useStandInPhoto.js';
import { getVisualSearch252Copy } from './visualSearch252Copy.js';

const VISUAL_SEARCH_STATES = ['loading', 'slow', 'empty', 'unavailable', 'limit', 'error'];
const TOAST_DURATION_MS = 2500;
// #93 §1 case 4 sets a search at 7 s or less on local hardware (NFR-P02); past this the page says so.
const SLOW_SEARCH_MS = 6000;

const FORCED = {
  loading: { status: 'searching' },
  slow: { status: 'searching', slow: true },
  empty: { status: 'results' },
  unavailable: { status: 'service_unavailable' },
  limit: { status: 'error', errorKind: 'rate_limited' },
  error: { status: 'error', errorKind: 'generic' },
};

export function useVisualSearchScreen({ onNavigate }) {
  const { setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = getVisualSearchCopy(preferences.language);
  const extra = getVisualSearch252Copy(english);
  const forcedState = usePrototypeState(VISUAL_SEARCH_STATES);
  const standIn = useStandInPhoto(Boolean(forcedState));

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

  const forced = forcedState ? FORCED[forcedState] : null;
  const view = forced
    ? {
        status: forced.status,
        previewUrl: standIn?.image ?? null,
        results: [],
        pagination: null,
        errorKind: forced.errorKind ?? null,
        slow: Boolean(forced.slow),
      }
    : {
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
    forcedState,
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
