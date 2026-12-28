import { useCallback, useMemo, useState } from 'react';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { reviewKey } from '../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../shared/reviewModeration/reviewModerationApi.js';
import InlineAnalysis from '../../../shared/reviewAnalysis/InlineAnalysis.jsx';

export function ReviewsPage({ navigationOptions = {}, onNavigate, onFilterChange }) {
  const { showToast } = useToast();
  const { request } = useStoreManager();
  const reviewsResource = useStoreResource('reviews');
  const english = useAuthPreferences().preferences.language === 'en';

  const serverReviews = reviewsResource.data?.reviews;
  const rules = reviewsResource.data?.rules;

  // Saved changes replace their review until the next server load brings the list back.
  const [local, setLocal] = useState({ base: null, updates: {} });
  const updates = local.base === serverReviews ? local.updates : null;
  const reviews = useMemo(
    () => (serverReviews ?? []).map((review) => updates?.[reviewKey(review)] ?? review),
    [serverReviews, updates],
  );
  const onUpdated = useCallback((updated) => {
    setLocal((prev) => ({
      base: serverReviews,
      updates: { ...(prev.base === serverReviews ? prev.updates : {}), [reviewKey(updated)]: updated },
    }));
  }, [serverReviews]);

  const api = useMemo(() => createReviewModerationApi({
    updateStatus: (source, id, body) => request('updateReviewStatus', source, id, body),
    savePublicReply: (source, id, body) => request('saveReviewPublicReply', source, id, body),
    removePublicReply: (source, id) => request('removeReviewPublicReply', source, id),
    events: (source, id, signal) => request('reviewEvents', source, id, signal),
  }), [request]);

  // A list without its rules (the reply limits, the auto-publish days) cannot be moderated.
  const status = (reviewsResource.error && !serverReviews) || (serverReviews && !rules)
    ? 'error'
    : !serverReviews ? 'loading' : reviews.length === 0 ? 'empty' : 'ready';

  return (
    <InlineAnalysis
      status={status}
      loadError={reviewsResource.error}
      onRetry={reviewsResource.refresh}
      reviews={reviews}
      // Only the online manager reaches this page (STORE_ROUTES), and only staff lists carry the analysis (#94).
      catalog={reviewsResource.data?.analysis ?? null}
      rules={rules}
      english={english}
      api={api}
      notify={showToast}
      chosen={navigationOptions}
      onChoose={onFilterChange}
      onUpdated={onUpdated}
      sendEmail={(review, body) => request('replyToReview', review.source, review.id, body)}
      onOpenConversation={(review) => onNavigate('messages', { tab: 'support', conversationId: review.support_conversation.id })}
    />
  );
}

export default ReviewsPage;
