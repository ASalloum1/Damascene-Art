// PROTOTYPE ONLY (#251) «آراء زبائننا» variant C: a navy band that shows one review at
// a time, large, with previous / next and the reviewers' names to jump to one. Nothing
// moves by itself. Order stays the API's (newest first, ADR 0031).
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Stars } from '../../../components/reviews/ReviewParts.jsx';
import { useReviewSurface } from '../../../components/reviews/useReviewSurface.js';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { formatLongDate, formatNumber } from '../format.js';
import { REVIEWS_COPY, t } from './reviewsCopy.js';
import styles from './ReviewsC.module.css';

export default function ReviewsC({ status, reviews }) {
  const { english, surfaceProps } = useReviewSurface();
  const [index, setIndex] = useState(0);
  // Empty or failed: the section stays hidden, as on the current page.
  if (status !== 'loading' && reviews.length === 0) return null;

  const count = reviews.length;
  const current = Math.min(index, Math.max(0, count - 1));
  const review = reviews[current];
  const step = (delta) => setIndex((current + delta + count) % count);
  // Previous points to the reading start: right in Arabic, left in English.
  const PrevIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;

  return (
    <section {...surfaceProps} className={`${surfaceProps.className} ${styles.section}`} aria-labelledby="home-reviews-title" id="home-reviews">
      <div className={styles.inner}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h2 id="home-reviews-title" className={styles.title}>{t(REVIEWS_COPY.title, english)}</h2>
            <p className={styles.lead}>{t(REVIEWS_COPY.lead, english)}</p>
          </div>
          {status === 'ready' && count > 1 ? (
            <div className={styles.controls}>
              <button type="button" className={styles.arrow} onClick={() => step(-1)} aria-label={t(REVIEWS_COPY.previous, english)}>
                <PrevIcon size={20} aria-hidden="true" />
              </button>
              <span className={styles.counter} aria-hidden="true">
                {formatNumber(current + 1, english)} {t(REVIEWS_COPY.of, english)} {formatNumber(count, english)}
              </span>
              <button type="button" className={styles.arrow} onClick={() => step(1)} aria-label={t(REVIEWS_COPY.next, english)}>
                <NextIcon size={20} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </header>

        {status === 'loading' ? (
          <div className={styles.stage} role="status" aria-label={t(REVIEWS_COPY.loading, english)}>
            <Skeleton variant="row" height={18} width="22%" className={styles.skeleton} />
            <Skeleton variant="row" height={34} count={2} className={styles.skeleton} />
            <Skeleton variant="row" height={16} width="30%" className={styles.skeleton} />
          </div>
        ) : (
          <>
            <figure className={styles.stage} aria-live="polite" key={current}>
              <Stars rating={review.rating} size={20} english={english} />
              <blockquote className={styles.quote} dir="auto">
                <p>{review.text}</p>
              </blockquote>
              <figcaption className={styles.byline}>
                <bdi className={styles.author}>{review.author ?? t(REVIEWS_COPY.customer, english)}</bdi>
                {review.submitted_at ? (
                  <time dateTime={review.submitted_at} className={styles.date}>{formatLongDate(review.submitted_at, english)}</time>
                ) : null}
              </figcaption>
            </figure>

            {count > 1 ? (
              <ol className={styles.names}>
                {reviews.map((item, itemIndex) => (
                  <li key={`${item.submitted_at}-${itemIndex}`}>
                    <button
                      type="button"
                      className={styles.name}
                      aria-current={itemIndex === current ? 'true' : undefined}
                      aria-label={`${t(REVIEWS_COPY.showReview, english)} ${item.author ?? t(REVIEWS_COPY.customer, english)}`}
                      onClick={() => setIndex(itemIndex)}
                    >
                      <bdi aria-hidden="true">{item.author ?? t(REVIEWS_COPY.customer, english)}</bdi>
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
