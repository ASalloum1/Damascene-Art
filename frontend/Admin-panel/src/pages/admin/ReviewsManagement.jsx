import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import { replyToReview } from '../../api/reviewsApi.js';
import {
  fetchReviewEvents,
  fetchReviews,
  removeReviewPublicReply,
  saveReviewPublicReply,
  updateReviewStatus,
} from '../../api/adminApi.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { reviewKey } from '../../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../../shared/reviewModeration/reviewModerationApi.js';
import InlineAnalysis from '../../../../shared/reviewAnalysis/InlineAnalysis.jsx';

const MODERATION_API = createReviewModerationApi({
  updateStatus: updateReviewStatus,
  savePublicReply: saveReviewPublicReply,
  removePublicReply: removeReviewPublicReply,
  events: (source, id, signal) => fetchReviewEvents(source, id, { signal }),
});

const sendEmailReply = (review, body) => replyToReview(review.source, review.id, body);

export default function ReviewsManagementPage({ navigationOptions = {}, onNavigate, onFilterChange }) {
  const { showToast } = useToast();
  const english = useAuthPreferences().preferences.language === 'en';

  const [list, setList] = useState({ reviews: [], rules: null, analysis: null });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchReviews({ signal: controller.signal })
      .then((data) => {
        if (!data?.rules) throw new Error('The review list came back without its rules.');
        setList({ reviews: data.reviews || [], rules: data.rules, analysis: data.analysis ?? null });
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ReviewsManagementPage: loading reviews failed', error);
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const onUpdated = useCallback((updated) => {
    setList((before) => ({ ...before, reviews: before.reviews.map((review) => (reviewKey(review) === reviewKey(updated) ? updated : review)) }));
  }, []);

  return (
    <InlineAnalysis
      status={loadError ? 'error' : isLoading ? 'loading' : list.reviews.length === 0 ? 'empty' : 'ready'}
      loadError={loadError}
      onRetry={reload}
      reviews={list.reviews}
      catalog={list.analysis}
      rules={list.rules}
      english={english}
      api={MODERATION_API}
      notify={showToast}
      chosen={navigationOptions}
      onChoose={onFilterChange}
      onUpdated={onUpdated}
      sendEmail={sendEmailReply}
      onOpenConversation={(review) => onNavigate('messages', { tab: 'support', conversationId: review.support_conversation.id })}
      showDistribution
    />
  );
}
