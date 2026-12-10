import { useState, useMemo, useEffect, useCallback } from 'react';
import { Send } from 'lucide-react';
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
  describeApiError,
  fetchReviewEvents,
  fetchReviews,
  removeReviewPublicReply,
  saveReviewPublicReply,
  updateReviewStatus,
} from '../../api/adminApi.js';
import { toArabicNum } from '../../utils/formatters.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { customerName, matchesQueueFilter, reviewKey, reviewSubject, reviewSummary } from '../../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../../shared/reviewModeration/reviewModerationApi.js';
import ReviewModerationBoard from '../../../../shared/reviewModeration/ReviewModerationBoard.jsx';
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

const RATING_VALUES = ['5', '4', '3', '2', '1'];
const ARABIC_RATING_LABELS = { 5: '٥ نجوم', 4: '٤ نجوم', 3: '٣ نجوم', 2: '٢ نجوم', 1: '١ نجمة' };

export default function ReviewsManagementPage({ onNavigate }) {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);
  const localNum = (value) => (english ? String(value) : toArabicNum(value));

  const [reviews, setReviews]     = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch]             = useState('');
  const [storeFilter, setStoreFilter]   = useState('');
  const [ratingFilter, setRatingFilter] = useState('');

  const [replyReview, setReplyReview] = useState(null);
  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [replyError, setReplyError] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchReviews({ signal: controller.signal })
      .then((data) => {
        setReviews(data?.reviews || []);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      const matchSearch = !q
        || (r.customer || '').toLowerCase().includes(q)
        || (r.product || '').toLowerCase().includes(q)
        || (r.text || '').toLowerCase().includes(q);
      const matchStore = !storeFilter || r.store === storeFilter;
      const matchRating = !ratingFilter || String(r.rating) === ratingFilter;
      return matchSearch && matchStore && matchRating;
    });
  }, [reviews, search, storeFilter, ratingFilter]);

  const summary = useMemo(() => reviewSummary(reviews), [reviews]);
  // Reviews awaiting a decision: overdue, or still inside the 72-hour window (owner, 2026-12-10).
  const attention = useMemo(() => reviews.filter((review) => matchesQueueFilter(review, 'decide')).length, [reviews]);

  const listStatus = loadError ? 'error' : isLoading ? 'loading' : reviews.length === 0 ? 'empty' : 'ready';

  function openReply(review) {
    setReplyReview(review);
    setReplySubject(english
      ? `Damascene Art's reply to your review: ${reviewSubject(review, true)}`
      : `رد من الفن الدمشقي على تقييمك: ${reviewSubject(review, false)}`);
    setReplyMessage('');
    setReplyError('');
  }

  function closeReply() {
    if (sendingReply) return;
    setReplyReview(null);
    setReplySubject('');
    setReplyMessage('');
    setReplyError('');
  }

  async function sendReply() {
    if (!replyReview) return;
    const subject = replySubject.trim();
    const message = replyMessage.trim();
    if (!subject) {
      setReplyError(t('يرجى إدخال موضوع الرسالة', 'Enter a subject for the email'));
      return;
    }
    if (message.length < 10) {
      setReplyError(t('يجب أن يحتوي الرد على ١٠ أحرف على الأقل', 'The reply needs at least 10 characters'));
      return;
    }

    setSendingReply(true);
    setReplyError('');
    try {
      await replyToReview(replyReview.source, replyReview.id, { subject, message });
      showToast({ message: t('تم إرسال الرد إلى العميل', 'Reply sent to the customer'), type: 'success' });
      setReplyReview(null);
      setReplySubject('');
      setReplyMessage('');
      setReplyError('');
    } catch (error) {
      console.error('ReviewsManagementPage.sendReply: email reply failed', {
        reviewId: replyReview.id,
        source: replyReview.source,
        status: error?.status,
      });
      setReplyError(describeApiError(error, t('تعذّر إرسال الرد، حاول مرة أخرى', 'Could not send the reply. Try again.')));
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <div className={`${styles.page} page-enter`} data-review-moderation="">
      <ReviewsPageHeader
        title={t('إدارة التقييمات', 'Review management')}
        subtitle={t('مراجعة تقييمات العملاء ونشرها أو إخفاؤها', 'Review customer feedback, then publish or hide it')}
        attention={attention > 0
          ? t(`${localNum(attention)} تنتظر قراراً`, `${localNum(attention)} need a decision`)
          : ''}
      />

      <ReviewModerationBoard
        status={listStatus}
        onRetry={reload}
        reviews={filtered}
        api={MODERATION_API}
        ui={MODERATION_UI}
        english={english}
        notify={showToast}
        onUpdated={onUpdated}
        onEmailReply={openReply}
        onOpenConversation={onOpenConversation}
        summary={<ReviewSummaryStrip summary={summary} english={english} showDistribution />}
        filters={(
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
        )}
      />

      <Modal
        isOpen={!!replyReview}
        onClose={closeReply}
        title={t('الرد على التقييم بالبريد الإلكتروني', 'Reply to the review by email')}
        closeLabel={t('إغلاق', 'Close')}
        dir={english ? 'ltr' : 'rtl'}
        lang={english ? 'en' : 'ar'}
        size="md"
        variant="review-moderation"
        closeOnBackdrop={!sendingReply}
        footer={(
          <>
            <Button variant="ghost" onClick={closeReply} disabled={sendingReply}>{t('إلغاء', 'Cancel')}</Button>
            <Button variant="primary" icon={Send} loading={sendingReply} onClick={sendReply}>{t('إرسال الرد', 'Send reply')}</Button>
          </>
        )}
      >
        {replyReview ? (
          <div className={styles.replyModalBody}>
            <div className={styles.replyModalSummary}>
              <div className={styles.replyMetaRow}><span className={styles.replyMetaLabel}>{t('العميل', 'Customer')}</span><span className={styles.replyMetaValue}>{customerName(replyReview, english)}</span></div>
              <div className={styles.replyMetaRow}><span className={styles.replyMetaLabel}>{t('البريد الإلكتروني', 'Email')}</span><span className={styles.replyMetaValue}>{replyReview.email}</span></div>
              <div className={styles.replyMetaRow}>
                <span className={styles.replyMetaLabel}>{replyReview.source === 'product' ? t('المنتج', 'Product') : t('نوع التقييم', 'Review of')}</span>
                <span className={styles.replyMetaValue}>{reviewSubject(replyReview, english)}</span>
              </div>
              <p className={styles.replyQuote} dir="auto">{replyReview.text}</p>
            </div>
            <InputField label={t('الموضوع', 'Subject')} value={replySubject} onChange={(event) => setReplySubject(event.target.value)} required disabled={sendingReply} />
            <TextArea label={t('نص الرد', 'Reply')} value={replyMessage} onChange={(event) => setReplyMessage(event.target.value)} rows={5} required disabled={sendingReply} error={replyError || undefined} placeholder={t('اكتب ردّك للعميل', 'Write your reply to the customer')} />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
