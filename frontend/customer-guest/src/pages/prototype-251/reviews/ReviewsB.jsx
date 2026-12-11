// PROTOTYPE ONLY (#251) «آراء زبائننا» variant B: the newest review as a large quote,
// the rest as a quiet ledger beside it. Order stays the API's (newest first, ADR 0031):
// the lead is the newest review, never one picked by its stars.
import { Quote } from 'lucide-react';
import { Stars } from '../../../components/reviews/ReviewParts.jsx';
import { useReviewSurface } from '../../../components/reviews/useReviewSurface.js';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { formatLongDate } from '../format.js';
import { REVIEWS_COPY, t } from './reviewsCopy.js';
import styles from './ReviewsB.module.css';

function Byline({ review, english }) {
  return (
    <p className={styles.byline}>
      <bdi className={styles.author}>{review.author ?? t(REVIEWS_COPY.customer, english)}</bdi>
      {review.submitted_at ? (
        <time className={styles.date} dateTime={review.submitted_at}>{formatLongDate(review.submitted_at, english)}</time>
      ) : null}
    </p>
  );
}

export default function ReviewsB({ status, reviews }) {
  const { english, surfaceProps } = useReviewSurface();
  // Empty or failed: the section stays hidden, as on the current page.
  if (status !== 'loading' && reviews.length === 0) return null;
  const [lead, ...rest] = reviews;

  return (
    <section {...surfaceProps} className={`${surfaceProps.className} ${styles.section}`} aria-labelledby="home-reviews-title" id="home-reviews">
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 id="home-reviews-title" className={styles.title}>{t(REVIEWS_COPY.title, english)}</h2>
          <p className={styles.lead}>{t(REVIEWS_COPY.lead, english)}</p>
        </header>

        {status === 'loading' ? (
          <div className={styles.layout} role="status" aria-label={t(REVIEWS_COPY.loading, english)}>
            <div className={styles.feature}>
              <Skeleton variant="row" height={22} width="40%" />
              <Skeleton variant="row" height={28} count={3} />
              <Skeleton variant="row" height={16} width="30%" />
            </div>
            <div className={styles.ledger}>
              <Skeleton variant="row" height={72} count={4} />
            </div>
          </div>
        ) : (
          <div className={styles.layout}>
            <figure className={styles.feature}>
              <Quote className={styles.quoteMark} size={40} strokeWidth={1.25} aria-hidden="true" />
              <Stars rating={lead.rating} size={18} english={english} />
              <blockquote className={styles.featureText} dir="auto">
                <p>{lead.text}</p>
              </blockquote>
              <figcaption>
                <Byline review={lead} english={english} />
              </figcaption>
            </figure>

            {rest.length > 0 ? (
              <ol className={styles.ledger}>
                {rest.map((review, index) => (
                  <li key={`${review.submitted_at}-${index}`} className={styles.entry}>
                    <Stars rating={review.rating} size={14} english={english} />
                    <p className={styles.entryText} dir="auto">{review.text}</p>
                    <Byline review={review} english={english} />
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
