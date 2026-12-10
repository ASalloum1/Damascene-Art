import { useState, useMemo, lazy, Suspense } from 'react';
import { Star, Check, X, Reply, Send, FileText } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import InputField from '../components/ui/InputField.jsx';
import TextArea from '../components/ui/TextArea.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toArabicNum } from '../utils/formatters.js';
import EmptyState from '../components/ui/EmptyState.jsx';
import SelectField from '../components/ui/SelectField.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useReviewModerationPrototype } from '../../../shared/reviewModeration/useReviewModerationPrototype.js';
import '../../../shared/reviewModeration/reviewModerationTheme.css';
import styles from './ReviewsPage.module.css';

// PROTOTYPE ONLY (#96 review moderation): `?variant=A|B|C` swaps the list for a
// moderation variant on stand-in data. Removed when the owner picks a variant.
const ReviewModerationPrototype = lazy(() => import('../../../shared/reviewModeration/ReviewModerationPrototype.jsx'));
const PROTOTYPE_UI = { Button, Badge, Modal, TextArea, EmptyState, SelectField, InputField };

// B.8 — Surface unanswered low-rating reviews first
const needsAttention = (review) => review.rating <= 3 && review.status === 'pending';
const reviewKey = (review) => `${review.source}-${review.id}`;
const statusLabel = (status) => ({ published: 'منشور', pending: 'بانتظار', rejected: 'مخفي' })[status] || status;

export function ReviewsPage() {
  const { showToast } = useToast();
  const { request } = useStoreManager();
  const reviewsResource = useStoreResource('reviews');
  const { preferences } = useAuthPreferences();
  const prototype = useReviewModerationPrototype();
  const serverReviews = reviewsResource.data?.reviews;
  const reviews = useMemo(() => (prototype ? prototype.reviews : serverReviews ?? []), [prototype, serverReviews]);
  const [replyTarget, setReplyTarget] = useState(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState('');
  const [sending, setSending] = useState(false);
  const [savingKey, setSavingKey] = useState(null);

  const sortedReviews = useMemo(() => {
    return [...reviews].sort((a, b) => {
      const aPriority = needsAttention(a) ? 1 : 0;
      const bPriority = needsAttention(b) ? 1 : 0;
      return bPriority - aPriority;
    });
  }, [reviews]);

  const attentionCount = useMemo(
    () => reviews.filter(needsAttention).length,
    [reviews]
  );

  const averageRating = reviews.length
    ? toArabicNum((reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1))
    : '٠';
  const pendingCount = reviews.filter((review) => review.status === 'pending').length;

  function openReply(review) {
    setReplyTarget(review);
    setSubject(`رد من الفن الدمشقي على تقييمك للمنتج: ${review.product ?? 'تجربة المتجر'}`);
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
      showToast({ message: 'يرجى إدخال موضوع الرسالة', type: 'warning' });
      return;
    }
    if (msg.length < 10) {
      setMessageError(
        msg.length === 0
          ? 'يرجى كتابة نص الرد'
          : 'يجب أن يحتوي الرد على ١٠ أحرف على الأقل'
      );
      return;
    }
    setMessageError('');
    setSending(true);
    try {
      // PROTOTYPE ONLY: stand-in reviews have no server row, so the email is not sent.
      if (prototype) await new Promise((resolve) => { setTimeout(resolve, 500); });
      else await request('replyToReview', replyTarget.source, replyTarget.id, { subject: subj, message: msg });
      showToast({ message: 'تم إرسال الرد بنجاح', type: 'success' });
      setReplyTarget(null);
      setSubject('');
      setMessage('');
    } catch {
      showToast({
        message: 'فشل إرسال الرد، يرجى المحاولة لاحقاً',
        type: 'error',
      });
    } finally {
      setSending(false);
    }
  }

  async function changeStatus(review, status) {
    const key = reviewKey(review);
    setSavingKey(`${key}:${status}`);
    try {
      await request('updateReviewStatus', review.source, review.id, status);
      showToast({ message: status === 'published' ? 'تم نشر التقييم' : 'تم إخفاء التقييم', type: 'success' });
      reviewsResource.refresh();
    } catch (error) {
      console.error('ReviewsPage.changeStatus: review update failed', {
        reviewId: review.id,
        source: review.source,
        status: error?.status,
      });
      showToast({ message: 'تعذّر تحديث التقييم، حاول مرة أخرى', type: 'error' });
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className={`${styles.page} page-enter`} data-review-moderation={prototype ? '' : undefined}>
      <header className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <Star size={32} strokeWidth={2} />
        </div>
        <h1 className={styles.pageTitle}>التقييمات والمراجعات</h1>
        {attentionCount > 0 ? (
          <Badge
            variant="danger"
            text={`${toArabicNum(attentionCount)} بحاجة إلى رد`}
          />
        ) : null}
      </header>

      {!prototype && reviewsResource.error ? <p role="alert">تعذّر تحميل التقييمات. تحقق من الاتصال ثم حدّث الصفحة.</p> : null}
      {!prototype && reviewsResource.isLoading ? <p role="status">جاري تحميل التقييمات...</p> : null}

      {prototype?.variant === 'B' ? null : (
      <div className={styles.statRow}>
        <div className="stagger-1">
          <StatCard
            icon={Star}
            label="متوسط التقييم"
            value={`${averageRating} / ٥`}
            color="gold"
            subtitle="إجمالي"
          />
        </div>
        <div className="stagger-2">
          <StatCard
            icon={FileText}
            label="تقييمات جديدة"
            value={toArabicNum(pendingCount)}
            color="blue"
            subtitle="بانتظار المراجعة"
          />
        </div>
      </div>
      )}

      {prototype ? (
        <Suspense fallback={null}>
          <ReviewModerationPrototype
            prototype={prototype}
            reviews={reviews}
            ui={PROTOTYPE_UI}
            english={preferences.language === 'en'}
            notify={showToast}
            onEmailReply={openReply}
            actor="Online Manager"
          />
        </Suspense>
      ) : (
      <div className={`${styles.reviewsCard} stagger-2`}>
        {sortedReviews.map((r) => (
          <div key={reviewKey(r)} className={styles.reviewCard}>
            <div className={styles.reviewHeader}>
              <div>
                <span className={styles.reviewAuthor}>{r.customer}</span>
                <span className={styles.reviewProduct}> — {r.product}</span>
              </div>
              <div className={styles.reviewMeta}>
                <span
                  className={styles.stars}
                  aria-label={`تقييم ${r.rating} من ٥`}
                >
                  {[...Array(5)].map((_, si) => (
                    <Star
                      key={si}
                      size={14}
                      className={si < r.rating ? styles.starFilled : styles.starEmpty}
                    />
                  ))}
                </span>
                  <Badge
                  text={statusLabel(r.status)}
                  variant={r.status === 'published' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}
                />
              </div>
            </div>
            <p className={styles.reviewText}>{r.text}</p>
            <div className={styles.reviewFooter}>
              <span className={styles.reviewDate}>{r.date}</span>
              <div className={styles.reviewActions}>
                {r.status === 'pending' ? (
                  <>
                    <Button
                      variant="success"
                      icon={Check}
                      size="sm"
                      loading={savingKey === `${reviewKey(r)}:published`}
                      disabled={savingKey !== null}
                      onClick={() => changeStatus(r, 'published')}
                    >
                      موافقة
                    </Button>
                    <Button
                      variant="danger"
                      icon={X}
                      size="sm"
                      loading={savingKey === `${reviewKey(r)}:rejected`}
                      disabled={savingKey !== null}
                      onClick={() => changeStatus(r, 'rejected')}
                    >
                      رفض
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="outline"
                  icon={Reply}
                  size="sm"
                  disabled={savingKey !== null}
                  onClick={() => openReply(r)}
                >
                  رد
                </Button>
              </div>
            </div>
          </div>
        ))}
        {!reviewsResource.isLoading && sortedReviews.length === 0 ? <p className={styles.reviewText}>لا توجد تقييمات حتى الآن.</p> : null}
      </div>
      )}

      <Modal
        isOpen={!!replyTarget}
        onClose={closeReply}
        title="الرد على التقييم"
        size="md"
        variant={prototype ? 'review-moderation' : undefined}
        closeOnBackdrop={!sending}
        footer={
          <>
            <Button variant="ghost" onClick={closeReply} disabled={sending}>إلغاء</Button>
            <Button variant="primary" icon={Send} loading={sending} onClick={sendReply}>إرسال الرد</Button>
          </>
        }
      >
        {replyTarget ? (
          <div className={styles.replyForm}>
            <div className={styles.replyInfoBlock}>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>العميل</span>
                <span className={styles.replyInfoValue}>{replyTarget.customer}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>البريد الإلكتروني</span>
                <span className={styles.replyInfoValue}>{replyTarget.email}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>المنتج</span>
                <span className={styles.replyInfoValue}>{replyTarget.product}</span>
              </div>
              <div className={styles.replyInfoRow}>
                <span className={styles.replyInfoLabel}>نص التقييم</span>
                <p className={styles.replyInfoText}>{replyTarget.text}</p>
              </div>
            </div>

            <InputField
              label="الموضوع"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              disabled={sending}
            />

            <TextArea
              label="نص الرد"
              required
              rows={6}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (messageError) setMessageError('');
              }}
              disabled={sending}
              error={messageError || undefined}
              placeholder="اكتب رسالتك للعميل (١٠ أحرف على الأقل)"
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default ReviewsPage;
