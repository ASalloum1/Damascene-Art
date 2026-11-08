import { useState, useEffect } from 'react';
import { Star, MessageSquareText } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { fetchMyReviews } from '../utils/customerApi.js';
import styles from './MyReviewsPage.module.css';

function toArabicNumerals(input) {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

function formatArabicDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const formatter = new Intl.DateTimeFormat('ar-SY', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return toArabicNumerals(formatter.format(date));
}

// Reviews are the rating and comment a customer left on their orders
// (GET /api/customers/carts/rate-feedbacks). The backend has no route to edit
// or delete them yet, so the list is read-only.
export function MyReviewsPage({ onNavigate }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [reviews, setReviews] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const list = await fetchMyReviews(baseUrl, buildRequestInit, controller.signal);
        const sorted = [...list].sort(
          (a, b) => new Date(b.updated_at ?? b.created_at) - new Date(a.updated_at ?? a.created_at)
        );
        setReviews(sorted);
        setIsLoading(false);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('MyReviewsPage: reviews request failed', err);
        setError('تعذّر تحميل تقييماتك، حاول مرة أخرى');
        setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  const renderStars = (rate) => {
    const filled = Math.max(0, Math.min(5, Number(rate) || 0));
    return (
      <span
        className={styles.stars}
        role="img"
        aria-label={`${toArabicNumerals(filled)} من ٥ نجوم`}
      >
        {Array.from({ length: 5 }, (_, i) => (
          <Star
            key={i}
            size={16}
            fill={i < filled ? 'var(--color-gold)' : 'none'}
            stroke={i < filled ? 'var(--color-gold)' : 'var(--color-stone-light)'}
            strokeWidth={1.5}
          />
        ))}
      </span>
    );
  };

  return (
    <div className={styles.page}>
      <SectionHeader
        title="تقييماتي"
        subtitle="آراؤك ساعدت الآخرين على اكتشاف الفن الدمشقي"
      />

      <div className={styles.card}>
        <h3 className={styles.cardHeading}>
          <MessageSquareText size={18} />
          تقييماتي على الطلبات
        </h3>

        {isLoading ? (
          <Skeleton variant="card" count={3} />
        ) : error ? (
          <p className={styles.errorMsg} role="alert">{error}</p>
        ) : reviews.length === 0 ? (
          <EmptyState
            icon={Star}
            title="لم تقيّم أي طلب بعد"
            description="شاركنا انطباعك عن قطعك المقتناة لإلهام الآخرين."
            actionLabel="تصفّح المتجر"
            onAction={() => onNavigate?.('shop')}
          />
        ) : (
          <ul className={styles.list} aria-label="تقييماتي">
            {reviews.map((review) => (
              <li key={review.id} className={styles.item}>
                <div className={styles.itemHeader}>
                  <span className={styles.productName}>
                    الطلب {review.order?.order_number ?? `#${review.id}`}
                  </span>
                  {review.rate !== null && review.rate !== undefined ? renderStars(review.rate) : null}
                </div>
                {review.feedback ? <p className={styles.reviewBody}>{review.feedback}</p> : null}
                <div className={styles.itemFooter}>
                  <span className={styles.reviewDate}>
                    {formatArabicDate(review.updated_at ?? review.created_at)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default MyReviewsPage;
