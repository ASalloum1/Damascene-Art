import { useCallback, useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import InputField from '../components/ui/InputField.jsx';
import TextArea from '../components/ui/TextArea.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import SelectField from '../components/ui/SelectField.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toArabicNum } from '../utils/formatters.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { customerName, matchesQueueFilter, reviewKey, reviewSubject, reviewSummary } from '../../../shared/reviewModeration/reviewModerationModel.js';
import { createReviewModerationApi } from '../../../shared/reviewModeration/reviewModerationApi.js';
import ReviewModerationBoard from '../../../shared/reviewModeration/ReviewModerationBoard.jsx';
import { ReviewSummaryStrip } from '../../../shared/reviewModeration/ReviewModerationParts.jsx';
import ReviewsPageHeader from '../../../shared/reviewModeration/ReviewsPageHeader.jsx';
import '../../../shared/reviewModeration/reviewModerationTheme.css';
import styles from './ReviewsPage.module.css';

const MODERATION_UI = { Button, Badge, Modal, TextArea, EmptyState, SelectField, InputField };

export function ReviewsPage({ onNavigate }) {
  const { showToast } = useToast();
  const { request } = useStoreManager();
  const reviewsResource = useStoreResource('reviews');
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);
  const localNum = (value) => (english ? String(value) : toArabicNum(value));
  const serverReviews = reviewsResource.data?.reviews;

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
  const listStatus = reviewsResource.error && !serverReviews
    ? 'error'
    : !serverReviews ? 'loading' : reviews.length === 0 ? 'empty' : 'ready';

  const [replyTarget, setReplyTarget] = useState(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState('');
  const [sending, setSending] = useState(false);

  function openReply(review) {
    setReplyTarget(review);
    setSubject(english
      ? `Damascene Art's reply to your review: ${reviewSubject(review, true)}`
      : review.source === 'product'
        ? `رد من الفن الدمشقي على تقييمك للمنتج: ${reviewSubject(review, false)}`
        : 'رد من الفن الدمشقي على تقييمك لتجربة المتجر');
    setMessage('');
    setMessageError('');
  }

  function closeReply() {
    if (sending) return;
    setReplyTarget(null);
    setSubject('');
    setMessage('');
    setMessageError('');
  }

  async function sendReply() {
    if (!replyTarget) return;
    const subj = subject.trim();
    const msg = message.trim();
    if (!subj) {
      setMessageError('');
      showToast({ message: t('يرجى إدخال موضوع الرسالة', 'Enter a subject for the email'), type: 'warning' });
      return;
    }
    if (msg.length < 10) {
      setMessageError(
        msg.length === 0
          ? t('يرجى كتابة نص الرد', 'Write the reply first')
          : t('يجب أن يحتوي الرد على ١٠ أحرف على الأقل', 'The reply needs at least 10 characters')
      );
      return;
    }
    setMessageError('');
    setSending(true);
    try {
      await request('replyToReview', replyTarget.source, replyTarget.id, { subject: subj, message: msg });
      showToast({ message: t('تم إرسال الرد بنجاح', 'Reply sent'), type: 'success' });
      setReplyTarget(null);
      setSubject('');
      setMessage('');
    } catch (error) {
      console.error('ReviewsPage.sendReply: email reply failed', {
        reviewId: replyTarget.id,
        source: replyTarget.source,
        status: error?.status,
      });
      showToast({
        message: t('فشل إرسال الرد، يرجى المحاولة لاحقاً', 'Could not send the reply. Try again later.'),
        type: 'error',
      });
    } finally {
      setSending(false);
    }
  }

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
        api={api}
        ui={MODERATION_UI}
        english={english}
        notify={showToast}
        onUpdated={onUpdated}
        onEmailReply={openReply}
        onOpenConversation={onOpenConversation}
        summary={<ReviewSummaryStrip summary={summary} english={english} showDistribution={false} />}
      />

      <Modal
        isOpen={!!replyTarget}
        onClose={closeReply}
        title={t('الرد على التقييم', 'Reply to the review')}
        closeLabel={t('إغلاق', 'Close')}
        dir={english ? 'ltr' : 'rtl'}
        lang={english ? 'en' : 'ar'}
        size="md"
        variant="review-moderation"
        closeOnBackdrop={!sending}
        footer={
          <>
            <Button variant="ghost" onClick={closeReply} disabled={sending}>{t('إلغاء', 'Cancel')}</Button>
            <Button variant="primary" icon={Send} loading={sending} onClick={sendReply}>{t('إرسال الرد', 'Send reply')}</Button>
          </>
        }
      >
        {replyTarget ? (
          <div className={styles.replyForm}>
            <div className={styles.replyInfoBlock}>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>{t('العميل', 'Customer')}</span>
                <span className={styles.replyInfoValue}>{customerName(replyTarget, english)}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>{t('البريد الإلكتروني', 'Email')}</span>
                <span className={styles.replyInfoValue}>{replyTarget.email}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>{replyTarget.source === 'product' ? t('المنتج', 'Product') : t('نوع التقييم', 'Review of')}</span>
                <span className={styles.replyInfoValue}>{reviewSubject(replyTarget, english)}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>{t('نص التقييم', 'Review')}</span>
                <p className={styles.replyInfoText} dir="auto">{replyTarget.text}</p>
              </div>
            </div>

            <InputField
              label={t('الموضوع', 'Subject')}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              disabled={sending}
            />

            <TextArea
              label={t('نص الرد', 'Reply')}
              required
              rows={6}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (messageError) setMessageError('');
              }}
              disabled={sending}
              error={messageError || undefined}
              placeholder={t('اكتب رسالتك للعميل (١٠ أحرف على الأقل)', 'Write your message to the customer (10 characters at least)')}
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default ReviewsPage;
