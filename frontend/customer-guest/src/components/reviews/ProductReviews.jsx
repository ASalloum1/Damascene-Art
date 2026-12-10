// Reviews on the product page (#96, element C, owner-approved variant B: a sticky
// side column). ProductPage loads the public summary and list once and hands the
// same result to <ProductRatingSlot> in the header and <ProductReviewsSlot> below,
// so both always show the same average (ADR 0031). A star filter asks the server
// for that rating's reviews. The customer's own review comes from useOwnProductReview.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, LogIn, MessageSquarePlus, PackageCheck, PenLine, RefreshCw } from 'lucide-react';
import { Button } from '../Button.jsx';
import { SectionHeader } from '../SectionHeader.jsx';
import { Skeleton } from '../Skeleton.jsx';
import {
  Disclosure,
  Distribution,
  PublicReviewCard,
  ReviewDraftForm,
  Stars,
  StatusNote,
  StatusPill,
  StoreReply,
} from './ReviewParts.jsx';
import { useApi } from '../../context/apiContext.js';
import { fetchProductReviews } from '../../api/catalogApi.js';
import { useOwnProductReview } from './useOwnProductReview.js';
import { useReviewSurface } from './useReviewSurface.js';
import {
  COPY,
  OWN_REVIEW_ID,
  fill,
  formatAverage,
  formatDate,
  pick,
  reviewCountLabel,
  starCountLabel,
} from './reviewCopy.js';
import styles from './ProductReviews.module.css';

const SECTION_ID = 'product-reviews';

function jumpTo(id) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  target.focus({ preventScroll: true });
}

/* ───────────────────────── Header slot ───────────────────────── */

/** `reviews` is ProductPage's load: { status: 'loading' | 'ready' | 'error', summary }. */
export function ProductRatingSlot({ reviews }) {
  const { english, surfaceProps: themed } = useReviewSurface();
  if (reviews.status === 'loading') return <Skeleton variant="row" width="140px" height="20px" />;
  if (reviews.status !== 'ready') return null;
  // The product header around this slot is light-only, so the slot keeps the
  // light tokens; only the reviews section below takes the dark remap.
  return (
    <div className={`${themed.className} ${styles.headerRating}`} lang={themed.lang} dir={themed.dir}>
      <HeaderRatingLink summary={reviews.summary} english={english} />
    </div>
  );
}

function HeaderRatingLink({ summary, english }) {
  if (!summary.count) {
    return (
      <span className={styles.headerLine}>
        <Stars rating={0} size={18} english={english} />
        <span className={styles.headerMuted}>{pick(english, COPY.noRatingsYet)}</span>
      </span>
    );
  }
  return (
    <span className={styles.headerLine}>
      <Stars rating={summary.average ?? 0} size={18} english={english} />
      <strong className={styles.headerAverage}>{formatAverage(english, summary.average ?? 0)}</strong>
      <a
        href={`#${SECTION_ID}`}
        className={styles.headerLink}
        onClick={(event) => {
          event.preventDefault();
          jumpTo(SECTION_ID);
        }}
      >
        {reviewCountLabel(english, summary.count)}
      </a>
      <a
        href={`#${OWN_REVIEW_ID}`}
        className={styles.headerLinkQuiet}
        onClick={(event) => {
          event.preventDefault();
          jumpTo(OWN_REVIEW_ID);
        }}
      >
        {pick(english, COPY.writeReview)}
      </a>
    </span>
  );
}

/* ───────────────────────── Reviews slot ───────────────────────── */

/**
 * The reviews with `filter` stars, asked of the server so the filter reaches past
 * the newest reviews the page lists. Null while no filter is chosen. `reloadKey`
 * is the page load's key, so a reload after sending also refreshes the filter.
 */
function useFilteredReviews(productId, filter, reloadKey) {
  const { baseUrl } = useApi();
  const [attempt, setAttempt] = useState(0);
  const key = `${productId}:${filter}:${reloadKey}:${attempt}`;
  const [load, setLoad] = useState({ key: null, status: 'loading', reviews: [] });
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    if (!filter || reloadKey === undefined) return undefined;
    const controller = new AbortController();
    fetchProductReviews(baseUrl, productId, controller.signal, { rating: filter })
      .then(({ reviews }) => setLoad({ key, status: 'ready', reviews }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('useFilteredReviews: filtered reviews request failed', { productId, rating: filter, status: error?.status });
        setLoad({ key, status: 'error', reviews: [] });
      });
    return () => controller.abort();
  }, [baseUrl, filter, key, productId, reloadKey]);

  if (!filter) return null;
  return load.key === key ? { ...load, retry } : { status: 'loading', reviews: [], retry };
}

/**
 * The reviews section. ProductPage mounts it with a key of the product and the
 * customer, so a new product or a new customer starts from a clean state.
 * `reviews` is the same load the header slot reads, with its `reviews` list;
 * `onReload` loads the list and summary again.
 */
export function ProductReviewsSlot({ productId, reviews, onReload, isLoggedIn, onSignIn }) {
  const { english, surfaceProps } = useReviewSurface();
  const own = useOwnProductReview(productId, isLoggedIn, onReload);
  const [filter, setFilter] = useState(0);
  const scrolled = useRef(false);

  // Signing in from this page comes back to #your-review.
  const ownReady = !own.signedIn || own.status !== 'loading';
  useEffect(() => {
    if (!ownReady || scrolled.current || window.location.hash !== `#${OWN_REVIEW_ID}`) return;
    scrolled.current = true;
    jumpTo(OWN_REVIEW_ID);
  }, [ownReady]);

  const ready = reviews.status === 'ready';
  const list = ready ? reviews.reviews : [];
  const summary = ready ? reviews.summary : null;
  const filtered = useFilteredReviews(productId, filter, ready ? reviews.key : undefined);
  const listed = filtered ?? { status: reviews.status, reviews: list };
  const retryList = filtered ? filtered.retry : onReload;

  return (
    <div {...surfaceProps} className={`${surfaceProps.className} ${styles.slot}`}>
      <section id={SECTION_ID} tabIndex={-1} className={styles.bSection} aria-labelledby="product-reviews-title">
        <div className={styles.bTitle} id="product-reviews-title">
          <SectionHeader title={pick(english, COPY.sectionTitle)} align="start" />
        </div>
        <div className={styles.bGrid}>
          <aside className={styles.bAside}>
            {summary ? (
              <div className={styles.bPanel}>
                <SummaryFigure summary={summary} english={english} />
                <Distribution summary={summary} english={english} selected={filter} onSelect={summary.count ? setFilter : undefined} compact />
                <Disclosure english={english} />
              </div>
            ) : reviews.status === 'loading' ? (
              <div className={styles.bPanel} aria-hidden="true">
                <Skeleton variant="card" height="160px" />
              </div>
            ) : null}
            <div className={styles.bPanel} id={OWN_REVIEW_ID} tabIndex={-1} role="region" aria-labelledby="own-review-title">
              <h3 className={styles.subTitle} id="own-review-title">{pick(english, own.mine ? COPY.yourReview : COPY.formTitle)}</h3>
              <OwnReviewBody own={own} english={english} onSignIn={onSignIn} />
            </div>
          </aside>
          <div className={styles.bMain} aria-busy={listed.status === 'loading'}>
            {listed.status === 'loading' ? (
              <Skeleton variant="card" height="96px" count={2} />
            ) : listed.status === 'error' ? (
              <div className={`${styles.empty} ${styles.listError}`} role="alert">
                <AlertCircle size={28} strokeWidth={1.6} aria-hidden="true" />
                <p className={styles.emptyTitle}>{pick(english, COPY.listError)}</p>
                <p>{pick(english, COPY.listErrorBody)}</p>
                <Button variant="outline" size="sm" className="reviews-outline" onClick={retryList}>
                  {pick(english, COPY.retry)}
                </Button>
              </div>
            ) : (
              <>
                {filter ? (
                  <p className={styles.filterLine} role="status">
                    {fill(pick(english, COPY.showingFiltered), { stars: starCountLabel(english, filter) })}
                    <button type="button" className={styles.linkButton} onClick={() => setFilter(0)}>{pick(english, COPY.clearFilter)}</button>
                  </p>
                ) : null}
                {!summary?.count ? (
                  <EmptyReviews english={english} />
                ) : listed.reviews.length === 0 ? (
                  <p className={styles.muted}>{pick(english, COPY.noneForFilter)}</p>
                ) : (
                  <ul className={styles.list}>
                    {listed.reviews.map((review, index) => (
                      <li key={`${review.author ?? ''}-${review.submitted_at}-${index}`}>
                        <PublicReviewCard review={review} english={english} replyCollapsible />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/* Own review: everything the signed-in customer sees about their review. */
function OwnReviewBody({ own, english, onSignIn }) {
  if (!own.signedIn) {
    return (
      <div className={styles.prompt}>
        <p>{pick(english, COPY.signedOut)}</p>
        <Button variant="outline" size="sm" className="reviews-outline" icon={LogIn} onClick={onSignIn}>{pick(english, COPY.signIn)}</Button>
      </div>
    );
  }
  if (own.status === 'loading') return <Skeleton variant="row" height="72px" />;
  if (own.status === 'error') {
    return (
      <div className={styles.prompt} role="alert">
        <p>{pick(english, COPY.ownError)}</p>
        <Button variant="outline" size="sm" className="reviews-outline" icon={RefreshCw} onClick={own.retry}>{pick(english, COPY.retry)}</Button>
      </div>
    );
  }
  if (!own.eligible) {
    return (
      <div className={styles.prompt}>
        <PackageCheck size={22} strokeWidth={1.6} aria-hidden="true" className={styles.promptIcon} />
        <div>
          <p className={styles.promptTitle}>{pick(english, COPY.notEligibleTitle)}</p>
          <p>{pick(english, COPY.notEligible)}</p>
        </div>
      </div>
    );
  }
  if (own.mine && (own.phase === 'idle' || own.phase === 'sent')) {
    return <OwnReviewCard mine={own.mine} sent={own.phase === 'sent'} rules={own.rules} english={english} onEdit={own.startEdit} />;
  }
  return (
    <ReviewDraftForm
      english={english}
      draft={own.draft}
      onDraftChange={own.setDraft}
      onSubmit={own.submit}
      onCancel={own.mine ? own.cancelEdit : undefined}
      phase={own.phase}
      fieldError={own.fieldError}
      errorBody={own.errorCopy ? pick(english, own.errorCopy) : undefined}
      max={own.rules.product_text_max}
      submitLabel={pick(english, own.mine ? COPY.update : COPY.submit)}
    />
  );
}

function OwnReviewCard({ mine, sent, rules, english, onEdit }) {
  return (
    <div className={styles.own}>
      {sent ? (
        <p className={styles.sent} role="status">
          <CheckCircle2 size={18} strokeWidth={1.8} aria-hidden="true" />
          {pick(english, COPY.sentTitle)}
        </p>
      ) : null}
      <div className={styles.ownHead}>
        <Stars rating={mine.rating} size={16} english={english} />
        <StatusPill status={mine.status} english={english} />
        <time className={styles.ownDate} dateTime={mine.submitted_at}>{formatDate(english, mine.submitted_at)}</time>
      </div>
      {mine.text ? <p className={styles.ownText} dir="auto">{mine.text}</p> : null}
      <StatusNote status={mine.status} reason={mine.hidden_reason} rules={rules} english={english} />
      <StoreReply reply={mine.reply} english={english} />
      <div>
        <Button variant="outline" size="sm" className="reviews-outline" icon={PenLine} onClick={onEdit}>{pick(english, COPY.edit)}</Button>
      </div>
    </div>
  );
}

function EmptyReviews({ english }) {
  return (
    <div className={styles.empty}>
      <MessageSquarePlus size={36} strokeWidth={1.3} aria-hidden="true" />
      <p className={styles.emptyTitle}>{pick(english, COPY.emptyTitle)}</p>
      <p>{pick(english, COPY.emptyBody)}</p>
    </div>
  );
}

function SummaryFigure({ summary, english }) {
  return (
    <div className={`${styles.figure} ${styles.figureSm}`}>
      {summary.count ? <span className={styles.figureNumber}>{formatAverage(english, summary.average ?? 0)}</span> : null}
      <span className={styles.figureMeta}>
        <Stars rating={summary.average ?? 0} size={16} english={english} />
        <span className={styles.figureCount}>
          {summary.count ? reviewCountLabel(english, summary.count) : pick(english, COPY.noRatingsYet)}
        </span>
      </span>
    </div>
  );
}
