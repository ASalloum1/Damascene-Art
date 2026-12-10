import { useState, useMemo, useEffect, useCallback, lazy, Suspense } from 'react';
import { Star, Check, EyeOff, StarHalf, AlertTriangle, Reply, Send } from 'lucide-react';
import StatCard from '../../components/ui/StatCard.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import InputField from '../../components/ui/InputField.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import MiniBar from '../../components/ui/MiniBar.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import SearchInput from '../../components/ui/SearchInput.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { replyToReview } from '../../api/reviewsApi.js';
import {
  describeApiError,
  fetchReviews,
  serverFieldErrors,
  updateReviewStatus,
} from '../../api/adminApi.js';
import { formatDate, toArabicNum } from '../../utils/formatters.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useReviewModerationPrototype } from '../../../../shared/reviewModeration/useReviewModerationPrototype.js';
import { matchesQueueFilter } from '../../../../shared/reviewModeration/reviewModerationModel.js';
import '../../../../shared/reviewModeration/reviewModerationTheme.css';
import styles from './ReviewsManagement.module.css';

// PROTOTYPE ONLY (#96 review moderation): `?variant=A|B|C` swaps the list for a
// moderation variant on stand-in data. Removed when the owner picks a variant.
const ReviewModerationPrototype = lazy(() => import('../../../../shared/reviewModeration/ReviewModerationPrototype.jsx'));
const PROTOTYPE_UI = { Button, Badge, Modal, TextArea, EmptyState, SelectField, InputField };

// Backend status keys (ApiPresenter::normalizeReviewStatus) and their labels.
const STATUS_META = {
  published: { label: 'منشور',   variant: 'success' },
  pending:   { label: 'بانتظار', variant: 'warning' },
  rejected:  { label: 'مخفي',    variant: 'danger' },
};

const STATUS_OPTIONS = Object.entries(STATUS_META).map(([value, { label }]) => ({ value, label }));

const RATING_OPTIONS = [
  { value: '5', label: '٥ نجوم' },
  { value: '4', label: '٤ نجوم' },
  { value: '3', label: '٣ نجوم' },
  { value: '2', label: '٢ نجوم' },
  { value: '1', label: '١ نجمة' },
];

const DIST_COLORS = {
  5: 'var(--color-green)',
  4: 'var(--color-blue)',
  3: 'var(--color-gold)',
  2: 'var(--color-orange)',
  1: 'var(--color-red)',
};

const SERVER_FIELD = { status: 'status' };
const SERVER_MESSAGES = { status: 'حالة التقييم غير مقبولة' };

// Unanswered low ratings come first.
const needsAttention = (r) => r.rating <= 3 && r.status === 'pending';

// Review ids are only unique within their source (product or general review).
const reviewKey = (r) => `${r.source}-${r.id}`;

function StarRating({ rating }) {
  return (
    <div className={styles.starRow} aria-label={`تقييم ${toArabicNum(rating)} من ٥`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          size={14}
          strokeWidth={1.8}
          className={s <= rating ? styles.starFilled : styles.starEmpty}
        />
      ))}
    </div>
  );
}

export default function ReviewsManagementPage() {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const prototype = useReviewModerationPrototype();
  const prototypeActive = Boolean(prototype);
  // PROTOTYPE ONLY: variant B brings its own summary strip and one toolbar for the filters.
  const compactChrome = prototypeActive;
  const t = (ar, en) => (english ? en : ar);
  const localNum = (value) => (english ? String(value) : toArabicNum(value));

  const [reviews, setReviews]     = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch]             = useState('');
  const [storeFilter, setStoreFilter]   = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // The review and target status being saved (`${key}:${status}`), and
  // the last error message per review.
  const [savingKey, setSavingKey]     = useState(null);
  const [cardErrors, setCardErrors]   = useState({});
  const [replyReview, setReplyReview] = useState(null);
  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [replyError, setReplyError] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    if (prototypeActive) {
      setIsLoading(false);
      return undefined;
    }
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
  }, [reloadKey, prototypeActive]);

  const listedReviews = prototype ? prototype.reviews : reviews;

  const reload = useCallback(() => {
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  const storeOptions = useMemo(() => {
    const names = new Set(listedReviews.map((r) => r.store).filter(Boolean));
    return [...names].sort().map((name) => ({ value: name, label: name }));
  }, [listedReviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = listedReviews.filter((r) => {
      const matchSearch = !q
        || (r.customer || '').toLowerCase().includes(q)
        || (r.product || '').toLowerCase().includes(q)
        || (r.text || '').toLowerCase().includes(q);
      const matchStore = !storeFilter || r.store === storeFilter;
      const matchRating = !ratingFilter || String(r.rating) === ratingFilter;
      const matchStatus = compactChrome || !statusFilter || r.status === statusFilter;
      return matchSearch && matchStore && matchRating && matchStatus;
    });
    // Stable sort: needs-attention first, server order kept within each group.
    return [...matched].sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)));
  }, [listedReviews, search, storeFilter, ratingFilter, statusFilter, compactChrome]);

  const stats = useMemo(() => {
    const total = listedReviews.length;
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    let pending = 0;
    let attention = 0;
    for (const review of listedReviews) {
      const rating = Number(review.rating || 0);
      sum += rating;
      if (counts[rating] !== undefined) counts[rating] += 1;
      if (review.status === 'pending') pending += 1;
      // Prototype: the owner counts attention by the 72-hour decision deadline (overdue or still open).
      if (prototypeActive ? matchesQueueFilter(review, 'decide') : needsAttention(review)) attention += 1;
    }
    const dist = [5, 4, 3, 2, 1].map((stars) => {
      const count = counts[stars];
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return { stars, pct, label: RATING_OPTIONS.find((o) => o.value === String(stars)).label };
    });
    return {
      total,
      pending,
      attention,
      average: total > 0 ? toArabicNum((sum / total).toFixed(1)) : '٠',
      dist,
    };
  }, [listedReviews, prototypeActive]);

  async function changeStatus(review, status) {
    const key = reviewKey(review);
    setSavingKey(`${key}:${status}`);
    setCardErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      const data = await updateReviewStatus(review.source, review.id, status);
      const updated = data?.review;
      setReviews((prev) => prev.map((r) => (
        reviewKey(r) === key ? (updated ? { ...r, ...updated } : { ...r, status }) : r
      )));
      showToast({
        message: status === 'published' ? 'تم نشر التقييم' : 'تم إخفاء التقييم',
        type: 'success',
      });
    } catch (error) {
      console.error(`ReviewsManagementPage.changeStatus: ${review.source} review ${review.id}`, error);
      const fieldErrors = serverFieldErrors(error, SERVER_FIELD, SERVER_MESSAGES);
      const message = describeApiError(error, 'تعذّر تغيير حالة التقييم، حاول مرة أخرى');
      setCardErrors((prev) => ({ ...prev, [key]: fieldErrors.status || message }));
      showToast({ message, type: 'error' });
    } finally {
      setSavingKey(null);
    }
  }

  function openReply(review) {
    setReplyReview(review);
    setReplySubject(english
      ? `Damascene Art's reply to your review: ${review.product ?? 'Store experience'}`
      : `رد من الفن الدمشقي على تقييمك: ${review.product ?? 'تجربة المتجر'}`);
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
      // PROTOTYPE ONLY: stand-in reviews have no server row, so the email is not sent.
      if (prototype) await new Promise((resolve) => { setTimeout(resolve, 500); });
      else await replyToReview(replyReview.source, replyReview.id, { subject, message });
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

  function renderList() {
    if (prototype) {
      return (
        <Suspense fallback={null}>
          <ReviewModerationPrototype
            prototype={prototype}
            reviews={filtered}
            ui={PROTOTYPE_UI}
            english={english}
            notify={showToast}
            onEmailReply={openReply}
            actor="Admin User"
            summaryDistribution
            filters={compactChrome ? (
              <>
                <SearchInput placeholder={english ? 'Search reviews…' : 'بحث في التقييمات...'} onSearch={setSearch} value={search} onChange={setSearch} lang={english ? 'en' : 'ar'} />
                <SelectField label="" options={storeOptions} value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)} placeholder={english ? 'All stores' : 'كل المتاجر'} />
                <SelectField
                  label=""
                  options={english ? RATING_OPTIONS.map((o) => ({ value: o.value, label: `${o.value} ★` })) : RATING_OPTIONS}
                  value={ratingFilter}
                  onChange={(e) => setRatingFilter(e.target.value)}
                  placeholder={english ? 'All ratings' : 'كل التقييمات'}
                />
              </>
            ) : null}
          />
        </Suspense>
      );
    }
    if (loadError) {
      return (
        <div className={styles.emptyWrapper} role="alert">
          <EmptyState
            icon={AlertTriangle}
            title="تعذّر تحميل التقييمات"
            description={describeApiError(loadError)}
            actionLabel="إعادة المحاولة"
            onAction={reload}
          />
        </div>
      );
    }
    if (isLoading) {
      return (
        <div className={styles.emptyWrapper} role="status">
          <EmptyState icon={Star} title="جارٍ تحميل التقييمات…" />
        </div>
      );
    }
    if (filtered.length === 0) {
      return (
        <div className={styles.emptyWrapper}>
          {reviews.length === 0 ? (
            <EmptyState
              icon={Star}
              title="لا توجد تقييمات بعد"
              description="ستظهر هنا تقييمات العملاء للمنتجات وللمتجر فور وصولها."
            />
          ) : (
            <EmptyState
              icon={Star}
              title="لا توجد نتائج"
              description="لا يوجد تقييم يطابق البحث أو التصفية."
            />
          )}
        </div>
      );
    }

    return (
      <div className={styles.reviewGrid}>
        {filtered.map((review) => {
          const key = reviewKey(review);
          const meta = STATUS_META[review.status] || { label: review.status_label, variant: 'default' };
          const busy = Boolean(savingKey);
          return (
            <article
              key={key}
              className={styles.reviewCard}
              aria-label={`تقييم ${review.customer}: ${review.product}`}
            >
              <div className={styles.reviewCardHeader}>
                <div className={styles.reviewInfo}>
                  <span className={styles.reviewCustomer}>{review.customer}</span>
                  <span className={styles.reviewProduct}>{review.product}</span>
                </div>
                <div className={styles.reviewHeaderRight}>
                  <Badge text={meta.label} variant={meta.variant} />
                </div>
              </div>

              <div className={styles.reviewMeta}>
                <StarRating rating={Number(review.rating || 0)} />
                <span className={styles.reviewDate}>{formatDate(review.date)}</span>
              </div>

              {review.text ? <p className={styles.reviewText}>{review.text}</p> : null}

              {cardErrors[key] ? (
                <p className={styles.reviewText} role="alert">{cardErrors[key]}</p>
              ) : null}

              <div className={styles.reviewFooter}>
                <span className={styles.reviewStore}>{review.store || 'تقييم عام للمتجر'}</span>
                <div className={styles.reviewActions}>
                  {review.email ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Reply}
                      disabled={busy}
                      onClick={() => openReply(review)}
                    >
                      رد بالبريد
                    </Button>
                  ) : null}
                  {review.status !== 'published' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Check}
                      loading={savingKey === `${key}:published`}
                      disabled={busy}
                      onClick={() => changeStatus(review, 'published')}
                    >
                      نشر
                    </Button>
                  ) : null}
                  {review.status !== 'rejected' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={EyeOff}
                      loading={savingKey === `${key}:rejected`}
                      disabled={busy}
                      onClick={() => changeStatus(review, 'rejected')}
                    >
                      إخفاء
                    </Button>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`${styles.page} page-enter`} data-review-moderation={prototype ? '' : undefined}>
      <div className={styles.pageHeader}>
        <div className={styles.headerIcon}>
          <Star size={35} strokeWidth={2} />
        </div>
        <div>
          <h1 className={styles.pageTitle}>{t('إدارة التقييمات', 'Review management')}</h1>
          <p className={styles.pageSubtitle}>{t('مراجعة تقييمات العملاء ونشرها أو إخفاؤها', 'Review customer feedback, then publish or hide it')}</p>
        </div>
        {stats.attention > 0 ? (
          <Badge variant="danger" text={prototypeActive
            ? t(`${localNum(stats.attention)} تنتظر قراراً`, `${localNum(stats.attention)} need a decision`)
            : t(`${localNum(stats.attention)} بحاجة إلى مراجعة`, `${localNum(stats.attention)} need review`)} />
        ) : null}
      </div>

      {compactChrome ? null : (<>
      {/* Stats Row */}
      <div className={styles.statsRow}>
        <StatCard
          icon={Star}
          label="متوسط التقييم"
          value={`${stats.average} / ٥`}
          color="gold"
          subtitle="كل التقييمات"
        />
        <StatCard
          icon={StarHalf}
          label="تقييمات جديدة"
          value={toArabicNum(stats.pending)}
          color="orange"
          subtitle="بانتظار المراجعة"
        />
        <StatCard
          icon={Star}
          label="إجمالي التقييمات"
          value={toArabicNum(stats.total)}
          color="blue"
          subtitle="جميع التقييمات"
        />
      </div>

      {/* Rating Distribution */}
      <div className={styles.distCard}>
        <h3 className={styles.distTitle}>توزيع التقييمات</h3>
        <div className={styles.distBars}>
          {stats.dist.map((d) => (
            <MiniBar
              key={d.stars}
              percentage={d.pct}
              label={d.label}
              value={`${toArabicNum(d.pct)}%`}
              color={DIST_COLORS[d.stars]}
              height={10}
            />
          ))}
        </div>
      </div>

      </>)}

      {/* Filters */}
      {compactChrome ? null : (
      <div className={styles.filterBar}>
        <div className={styles.searchWrapper}>
          <SearchInput
            placeholder="بحث في التقييمات..."
            onSearch={setSearch}
            value={search}
            onChange={setSearch}
          />
        </div>
        <SelectField
          label=""
          options={storeOptions}
          value={storeFilter}
          onChange={(e) => setStoreFilter(e.target.value)}
          placeholder="كل المتاجر"
        />
        <SelectField
          label=""
          options={RATING_OPTIONS}
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value)}
          placeholder="كل التقييمات"
        />
        <SelectField
          label=""
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          placeholder="كل الحالات"
        />
      </div>
      )}

      {renderList()}

      <Modal
        isOpen={!!replyReview}
        onClose={closeReply}
        title={t('الرد على التقييم بالبريد الإلكتروني', 'Reply to the review by email')}
        closeLabel={t('إغلاق', 'Close')}
        dir={english ? 'ltr' : 'rtl'}
        lang={english ? 'en' : 'ar'}
        size="md"
        variant={prototype ? 'review-moderation' : undefined}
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
              <div className={styles.replyMetaRow}><span className={styles.replyMetaLabel}>{t('العميل', 'Customer')}</span><span className={styles.replyMetaValue}>{replyReview.customer}</span></div>
              <div className={styles.replyMetaRow}><span className={styles.replyMetaLabel}>{t('البريد الإلكتروني', 'Email')}</span><span className={styles.replyMetaValue}>{replyReview.email}</span></div>
              <div className={styles.replyMetaRow}>
                <span className={styles.replyMetaLabel}>{replyReview.product ? t('المنتج', 'Product') : t('نوع التقييم', 'Review of')}</span>
                <span className={styles.replyMetaValue}>{replyReview.product ?? t('تجربة المتجر', 'Store experience')}</span>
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
