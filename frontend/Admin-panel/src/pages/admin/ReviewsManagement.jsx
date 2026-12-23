import { useState, useMemo, useEffect, useCallback } from 'react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import InputField from '../../components/ui/InputField.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import SearchInput from '../../components/ui/SearchInput.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { replyToReview } from '../../api/reviewsApi.js';
import {
  fetchReviewEvents,
  fetchReviews,
  removeReviewPublicReply,
  saveReviewPublicReply,
  updateReviewStatus,
} from '../../api/adminApi.js';
import { toLatinNum } from '../../utils/formatters.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { countWords } from '../../../../shared/countWords.mjs';
import { STORE_NAME } from '../../../../shared/storeBrand.mjs';
import { matchesQueueFilter, reviewKey, reviewSubject, reviewSummary } from '../../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../../shared/reviewModeration/reviewModerationApi.js';
import ReviewEmailReplyModal from '../../../../shared/reviewModeration/ReviewEmailReplyModal.jsx';
import { ReviewSummaryStrip } from '../../../../shared/reviewModeration/ReviewModerationParts.jsx';
import ReviewsPageHeader from '../../../../shared/reviewModeration/ReviewsPageHeader.jsx';
import InlineAnalysis from '../../../../shared/reviewAnalysis/InlineAnalysis.jsx';
import '../../../../shared/reviewModeration/reviewModerationTheme.css';
import styles from './ReviewsManagement.module.css';

const MODERATION_UI = { Button, Badge, ConfirmModal, Modal, TextArea, EmptyState, InputField };

const MODERATION_API = createReviewModerationApi({
  updateStatus: updateReviewStatus,
  savePublicReply: saveReviewPublicReply,
  removePublicReply: removeReviewPublicReply,
  events: (source, id, signal) => fetchReviewEvents(source, id, { signal }),
});

const sendEmailReply = (review, body) => replyToReview(review.source, review.id, body);

const RATING_VALUES = ['5', '4', '3', '2', '1'];

export default function ReviewsManagementPage({ navigationOptions = {}, onNavigate, onFilterChange }) {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);

  const [reviews, setReviews]     = useState([]);
  const [rules, setRules]         = useState(null);
  const [analysisCatalog, setAnalysisCatalog] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // The filters live in the address, so a refresh or a shared link keeps them.
  const search = navigationOptions.q ?? '';
  const ratingFilter = RATING_VALUES.includes(navigationOptions.rating) ? navigationOptions.rating : '';

  const [replyReview, setReplyReview] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchReviews({ signal: controller.signal })
      .then((data) => {
        if (!data?.rules) throw new Error('The review list came back without its rules.');
        setReviews(data.reviews || []);
        setRules(data.rules);
        setAnalysisCatalog(data.analysis ?? null);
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
    setReviews((list) => list.map((r) => (reviewKey(r) === reviewKey(updated) ? updated : r)));
  }, []);

  const onOpenConversation = useCallback((review) => {
    onNavigate?.('messages', { tab: 'support', conversationId: review.support_conversation.id });
  }, [onNavigate]);

  const ratingOptions = useMemo(
    () => RATING_VALUES.map((value) => ({ value, label: english ? `${value} ★` : countWords('star', Number(value)) })),
    [english],
  );

  const matchesFilters = useCallback((r) => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q
      || (r.customer || '').toLowerCase().includes(q)
      || (r.product || '').toLowerCase().includes(q)
      || (r.text || '').toLowerCase().includes(q);
    const matchRating = !ratingFilter || String(r.rating) === ratingFilter;
    return matchSearch && matchRating;
  }, [search, ratingFilter]);
  const filtered = useMemo(() => reviews.filter(matchesFilters), [reviews, matchesFilters]);

  // Reviews awaiting a decision: overdue, or still inside the 72-hour window (owner, 2026-12-10).
  const attention = useMemo(() => reviews.filter((review) => matchesQueueFilter(review, 'decide')).length, [reviews]);

  const listStatus = loadError ? 'error' : isLoading ? 'loading' : reviews.length === 0 ? 'empty' : 'ready';

  const filters = (
    <>
      <SearchInput
        placeholder={t('بحث في التقييمات...', 'Search reviews…')}
        value={search}
        onChange={(q) => onFilterChange({ q })}
        lang={english ? 'en' : 'ar'}
      />
      <SelectField
        label=""
        ariaLabel={t('تصفية حسب التقييم', 'Filter by rating')}
        options={ratingOptions}
        value={ratingFilter}
        onChange={(e) => onFilterChange({ rating: e.target.value })}
        placeholder={t('كل التقييمات', 'All ratings')}
      />
    </>
  );
  // Each kind of review gets its own figures (design A).
  const renderSummary = useCallback(
    (list) => <ReviewSummaryStrip summary={reviewSummary(list)} english={english} showDistribution />,
    [english],
  );

  const replySubjectFor = (review) => (english
    ? `${STORE_NAME}'s reply to your review: ${reviewSubject(review, true)}`
    : `رد من ${STORE_NAME} على تقييمك: ${reviewSubject(review, false)}`);

  return (
    <div className={`${styles.page} page-enter`} data-review-moderation="">
      <ReviewsPageHeader
        title={t('إدارة التقييمات', 'Review management')}
        subtitle={t('مراجعة تقييمات العملاء ونشرها أو إخفاؤها', 'Review customer feedback, then publish or hide it')}
        attention={attention > 0
          ? t(`${toLatinNum(attention)} تنتظر قراراً`, `${toLatinNum(attention)} need a decision`)
          : ''}
      />

      <InlineAnalysis
        status={listStatus}
        loadError={loadError}
        onRetry={reload}
        chosen={navigationOptions}
        onChoose={onFilterChange}
        reviews={filtered}
        catalog={analysisCatalog}
        rules={rules}
        api={MODERATION_API}
        ui={MODERATION_UI}
        english={english}
        notify={showToast}
        onUpdated={onUpdated}
        onEmailReply={setReplyReview}
        onOpenConversation={onOpenConversation}
        renderSummary={renderSummary}
        filters={filters}
      />

      <ReviewEmailReplyModal
        review={replyReview}
        rules={rules}
        ui={MODERATION_UI}
        english={english}
        subjectFor={replySubjectFor}
        send={sendEmailReply}
        notify={showToast}
        onClose={() => setReplyReview(null)}
      />
    </div>
  );
}
