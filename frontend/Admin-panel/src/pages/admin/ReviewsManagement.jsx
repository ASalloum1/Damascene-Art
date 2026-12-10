import { lazy, Suspense, useState, useMemo, useEffect, useCallback } from 'react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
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
import { toArabicNum } from '../../utils/formatters.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { matchesQueueFilter, reviewKey, reviewSubject, reviewSummary } from '../../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../../shared/reviewModeration/reviewModerationApi.js';
import ReviewModerationBoard from '../../../../shared/reviewModeration/ReviewModerationBoard.jsx';
import ReviewEmailReplyModal from '../../../../shared/reviewModeration/ReviewEmailReplyModal.jsx';
import { ReviewSummaryStrip } from '../../../../shared/reviewModeration/ReviewModerationParts.jsx';
import ReviewsPageHeader from '../../../../shared/reviewModeration/ReviewsPageHeader.jsx';
import '../../../../shared/reviewModeration/reviewModerationTheme.css';
import styles from './ReviewsManagement.module.css';

const MODERATION_UI = { Button, Badge, Modal, TextArea, EmptyState, InputField };

const MODERATION_API = createReviewModerationApi({
  updateStatus: updateReviewStatus,
  savePublicReply: saveReviewPublicReply,
  removePublicReply: removeReviewPublicReply,
  events: (source, id, signal) => fetchReviewEvents(source, id, { signal }),
});

const sendEmailReply = (review, body) => replyToReview(review.source, review.id, body);

// #238 prototype: `?variant=` shows the review analysis layouts on stand-in data, on the
// dev server only. #122 replaces this with the chosen layout and removes the stand-in.
const ReviewAnalysisPrototype = import.meta.env.DEV
  ? lazy(() => import('../../prototype/reviewAnalysisStandIn.jsx'))
  : null;

const RATING_VALUES = ['5', '4', '3', '2', '1'];
const ARABIC_RATING_LABELS = { 5: '٥ نجوم', 4: '٤ نجوم', 3: '٣ نجوم', 2: '٢ نجوم', 1: '١ نجمة' };

export default function ReviewsManagementPage({ onNavigate, navigationOptions, onFilterChange }) {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);
  const localNum = (value) => (english ? String(value) : toArabicNum(value));

  const [reviews, setReviews]     = useState([]);
  const [rules, setRules]         = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch]             = useState('');
  const [storeFilter, setStoreFilter]   = useState('');
  const [ratingFilter, setRatingFilter] = useState('');

  const [replyReview, setReplyReview] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchReviews({ signal: controller.signal })
      .then((data) => {
        if (!data?.rules) throw new Error('The review list came back without its rules.');
        setReviews(data.reviews || []);
        setRules(data.rules);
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

  const storeOptions = useMemo(() => {
    const names = new Set(reviews.map((r) => r.store).filter(Boolean));
    return [...names].sort().map((name) => ({ value: name, label: name }));
  }, [reviews]);

  const ratingOptions = useMemo(
    () => RATING_VALUES.map((value) => ({ value, label: english ? `${value} ★` : ARABIC_RATING_LABELS[value] })),
    [english],
  );

  const matchesFilters = useCallback((r) => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q
      || (r.customer || '').toLowerCase().includes(q)
      || (r.product || '').toLowerCase().includes(q)
      || (r.text || '').toLowerCase().includes(q);
    const matchStore = !storeFilter || r.store === storeFilter;
    const matchRating = !ratingFilter || String(r.rating) === ratingFilter;
    return matchSearch && matchStore && matchRating;
  }, [search, storeFilter, ratingFilter]);
  const filtered = useMemo(() => reviews.filter(matchesFilters), [reviews, matchesFilters]);

  const summary = useMemo(() => reviewSummary(reviews), [reviews]);
  // Reviews awaiting a decision: overdue, or still inside the 72-hour window (owner, 2026-12-10).
  const attention = useMemo(() => reviews.filter((review) => matchesQueueFilter(review, 'decide')).length, [reviews]);

  const listStatus = loadError ? 'error' : isLoading ? 'loading' : reviews.length === 0 ? 'empty' : 'ready';

  const filters = (
    <>
      <SearchInput
        placeholder={t('بحث في التقييمات...', 'Search reviews…')}
        onSearch={setSearch}
        value={search}
        onChange={setSearch}
        lang={english ? 'en' : 'ar'}
      />
      <SelectField
        label=""
        ariaLabel={t('تصفية حسب المتجر', 'Filter by store')}
        options={storeOptions}
        value={storeFilter}
        onChange={(e) => setStoreFilter(e.target.value)}
        placeholder={t('كل المتاجر', 'All stores')}
      />
      <SelectField
        label=""
        ariaLabel={t('تصفية حسب التقييم', 'Filter by rating')}
        options={ratingOptions}
        value={ratingFilter}
        onChange={(e) => setRatingFilter(e.target.value)}
        placeholder={t('كل التقييمات', 'All ratings')}
      />
    </>
  );
  const prototypeQuery = ReviewAnalysisPrototype && navigationOptions?.variant ? navigationOptions : null;

  const replySubjectFor = (review) => (english
    ? `Damascene Art's reply to your review: ${reviewSubject(review, true)}`
    : `رد من الفن الدمشقي على تقييمك: ${reviewSubject(review, false)}`);

  return (
    <div className={`${styles.page} page-enter`} data-review-moderation="">
      <ReviewsPageHeader
        title={t('إدارة التقييمات', 'Review management')}
        subtitle={t('مراجعة تقييمات العملاء ونشرها أو إخفاؤها', 'Review customer feedback, then publish or hide it')}
        attention={attention > 0
          ? t(`${localNum(attention)} تنتظر قراراً`, `${localNum(attention)} need a decision`)
          : ''}
      />

      {prototypeQuery ? (
        <Suspense fallback={null}>
          <ReviewAnalysisPrototype
            query={prototypeQuery}
            onQueryChange={onFilterChange}
            status={listStatus}
            onRetry={reload}
            reviews={reviews}
            hostFilter={matchesFilters}
            showDistribution
            rules={rules}
            api={MODERATION_API}
            ui={MODERATION_UI}
            english={english}
            notify={showToast}
            onUpdated={onUpdated}
            onEmailReply={setReplyReview}
            onOpenConversation={onOpenConversation}
            filters={filters}
          />
        </Suspense>
      ) : (
        <ReviewModerationBoard
          status={listStatus}
          onRetry={reload}
          reviews={filtered}
          rules={rules}
          api={MODERATION_API}
          ui={MODERATION_UI}
          english={english}
          notify={showToast}
          onUpdated={onUpdated}
          onEmailReply={setReplyReview}
          onOpenConversation={onOpenConversation}
          summary={<ReviewSummaryStrip summary={summary} english={english} showDistribution />}
          filters={filters}
        />
      )}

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
