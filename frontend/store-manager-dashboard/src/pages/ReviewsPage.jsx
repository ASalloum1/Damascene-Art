import { useCallback, useMemo, useState } from 'react';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import InputField from '../components/ui/InputField.jsx';
import TextArea from '../components/ui/TextArea.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { matchesQueueFilter, reviewKey, reviewSubject, reviewSummary } from '../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../shared/reviewModeration/reviewModerationApi.js';
import ReviewModerationBoard from '../../../shared/reviewModeration/ReviewModerationBoard.jsx';
import ReviewEmailReplyModal from '../../../shared/reviewModeration/ReviewEmailReplyModal.jsx';
import { ReviewSummaryStrip } from '../../../shared/reviewModeration/ReviewModerationParts.jsx';
import ReviewsPageHeader from '../../../shared/reviewModeration/ReviewsPageHeader.jsx';
import '../../../shared/reviewModeration/reviewModerationTheme.css';
import styles from './ReviewsPage.module.css';

const MODERATION_UI = { Button, Badge, ConfirmModal, Modal, TextArea, EmptyState, InputField };

export function ReviewsPage({ onNavigate }) {
  const { showToast } = useToast();
  const { request } = useStoreManager();
  const reviewsResource = useStoreResource('reviews');
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);
  const localNum = (value) => (english ? String(value) : toLatinNum(value));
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

  const onOpenConversation = useCallback((review) => {
    onNavigate?.('messages', { tab: 'support', conversationId: review.support_conversation.id });
  }, [onNavigate]);

  const summary = useMemo(() => reviewSummary(reviews), [reviews]);
  // Reviews awaiting a decision: overdue, or still inside the 72-hour window (owner, 2026-12-10).
  const attention = useMemo(() => reviews.filter((review) => matchesQueueFilter(review, 'decide')).length, [reviews]);
  // A list without its rules (the reply limits, the auto-publish days) cannot be moderated.
  const listStatus = (reviewsResource.error && !serverReviews) || (serverReviews && !rules)
    ? 'error'
    : !serverReviews ? 'loading' : reviews.length === 0 ? 'empty' : 'ready';

  const [replyTarget, setReplyTarget] = useState(null);
  const sendEmailReply = useCallback(
    (review, body) => request('replyToReview', review.source, review.id, body),
    [request],
  );
  const replySubjectFor = (review) => (english
    ? `Damascene Art's reply to your review: ${reviewSubject(review, true)}`
    : review.source === 'product'
      ? `رد من الفن الدمشقي على تقييمك للمنتج: ${reviewSubject(review, false)}`
      : 'رد من الفن الدمشقي على تقييمك لتجربة المتجر');

  return (
    <div className={`${styles.page} page-enter`} dir={english ? 'ltr' : 'rtl'} data-review-moderation="">
      <ReviewsPageHeader
        title={t('التقييمات والمراجعات', 'Reviews & Ratings')}
        subtitle={t('مراجعة تقييمات العملاء ونشرها أو إخفاؤها', 'Review customer feedback, then publish or hide it')}
        attention={attention > 0
          ? t(`${localNum(attention)} تنتظر قراراً`, `${localNum(attention)} need a decision`)
          : ''}
      />

      <ReviewModerationBoard
        status={listStatus}
        onRetry={reviewsResource.refresh}
        reviews={reviews}
        rules={rules}
        api={api}
        ui={MODERATION_UI}
        english={english}
        notify={showToast}
        onUpdated={onUpdated}
        onEmailReply={setReplyTarget}
        onOpenConversation={onOpenConversation}
        summary={<ReviewSummaryStrip summary={summary} english={english} showDistribution={false} />}
      />

      <ReviewEmailReplyModal
        review={replyTarget}
        rules={rules}
        ui={MODERATION_UI}
        english={english}
        subjectFor={replySubjectFor}
        send={sendEmailReply}
        notify={showToast}
        onClose={() => setReplyTarget(null)}
      />
    </div>
  );
}

export default ReviewsPage;
