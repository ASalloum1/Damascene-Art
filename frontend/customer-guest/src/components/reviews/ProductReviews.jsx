// Element C of #96: reviews on the product page. Three variants, switchable with
// ?variant=A|B|C. The product page mounts <ProductRatingSlot> where the header rating
// sits and <ProductReviewsSlot> where the review form and list sit.
//
// PROTOTYPE: data comes from reviewsPrototypeData.js and the customer's own review
// from useOwnReviewPrototype (?state=, ?reason=, ?list=). Nothing calls the API.
import { useEffect, useId, useRef, useState } from 'react';
import { BarChart3, LogIn, MessageSquarePlus, PackageCheck, PenLine, X, CheckCircle2 } from 'lucide-react';
import { Button } from '../Button.jsx';
import { SectionHeader } from '../SectionHeader.jsx';
import { PrototypeBar } from '../prototype/PrototypeBar.jsx';
import { usePrototypeParam } from '../prototype/prototypeUrl.js';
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
import { useReviewSurface } from './useReviewSurface.js';
import {
  COPY,
  HIDE_REASONS,
  PRODUCT_TEXT_MAX,
  fill,
  formatAverage,
  formatDate,
  pick,
  reviewCountLabel,
  starCountLabel,
} from './reviewCopy.js';
import { PROTOTYPE_PRODUCT_REVIEWS, summarize } from './reviewsPrototypeData.js';
import { PRODUCT_FORM_STATES, useOwnReviewPrototype } from './useOwnReviewPrototype.js';
import styles from './ProductReviews.module.css';

const VARIANTS = [
  { key: 'A', name: 'الملخّص فوق القائمة', nameEn: 'Summary above the list' },
  { key: 'B', name: 'عمود جانبي ثابت', nameEn: 'Sticky side column' },
  { key: 'C', name: 'الملخّص في رأس الصفحة', nameEn: 'Summary in the product header' },
];

const REASON_OPTIONS = Object.entries(HIDE_REASONS).map(([value, label]) => ({ value, ...label }));
const LIST_OPTIONS = [
  { value: 'some', ar: 'توجد تقييمات', en: 'With reviews' },
  { value: 'none', ar: 'لا تقييمات بعد', en: 'No reviews yet' },
];

const SECTION_ID = 'product-reviews';

function usePrototypeReviews() {
  const list = usePrototypeParam('list', 'some');
  const reviews = list === 'none' ? [] : PROTOTYPE_PRODUCT_REVIEWS;
  return { reviews, summary: summarize(reviews) };
}

function jumpTo(id) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  target.focus({ preventScroll: true });
}

/* ───────────────────────── Header slot ───────────────────────── */

export function ProductRatingSlot() {
  const variant = usePrototypeParam('variant', 'A');
  const { english, surfaceProps: themed } = useReviewSurface();
  // The product header around this slot is light-only, so the slot keeps the
  // light tokens; only the reviews section below takes the dark remap.
  const surfaceProps = { className: themed.className, lang: themed.lang, dir: themed.dir };
  const { summary } = usePrototypeReviews();
  if (variant === 'C') return <HeaderSummaryC summary={summary} english={english} surfaceProps={surfaceProps} />;
  return (
    <div {...surfaceProps} className={`${surfaceProps.className} ${styles.headerRating}`}>
      <HeaderRatingLink summary={summary} english={english} target={variant === 'B' ? 'your-review' : SECTION_ID} variant={variant} />
    </div>
  );
}

function HeaderRatingLink({ summary, english, target, variant }) {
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
      <Stars rating={summary.average} size={18} english={english} />
      <strong className={styles.headerAverage}>{formatAverage(english, summary.average)}</strong>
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
      {variant === 'B' ? (
        <a
          href={`#${target}`}
          className={styles.headerLinkQuiet}
          onClick={(event) => {
            event.preventDefault();
            jumpTo(target);
          }}
        >
          {pick(english, COPY.writeReview)}
        </a>
      ) : null}
    </span>
  );
}

function HeaderSummaryC({ summary, english, surfaceProps }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div {...surfaceProps} className={`${surfaceProps.className} ${styles.headerSummary}`}>
      <div className={styles.headerSummaryRow}>
        {summary.count ? <span className={styles.headerBig}>{formatAverage(english, summary.average)}</span> : null}
        <span className={styles.headerSummaryMeta}>
          <Stars rating={summary.average} size={16} english={english} />
          <a
            href={`#${SECTION_ID}`}
            className={styles.headerLink}
            onClick={(event) => {
              event.preventDefault();
              jumpTo(SECTION_ID);
            }}
          >
            {summary.count ? reviewCountLabel(english, summary.count) : pick(english, COPY.noRatingsYet)}
          </a>
        </span>
        {summary.count ? (
          <button
            type="button"
            className={styles.headerToggle}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
          >
            <BarChart3 size={15} strokeWidth={1.8} aria-hidden="true" />
            {english ? 'Rating breakdown' : 'توزيع التقييمات'}
          </button>
        ) : null}
      </div>
      {open ? (
        <div id={panelId} className={styles.headerPanel}>
          <Distribution summary={summary} english={english} compact />
          <Disclosure english={english} />
        </div>
      ) : null}
    </div>
  );
}

/* ───────────────────────── Reviews slot ───────────────────────── */

export function ProductReviewsSlot({ isLoggedIn, onNavigate, productName }) {
  const variant = usePrototypeParam('variant', 'A');
  const scenario = usePrototypeParam('state', isLoggedIn ? 'eligible' : 'guest');
  const reason = usePrototypeParam('reason', 'personal_data');
  const { english, surfaceProps } = useReviewSurface();
  const { reviews, summary } = usePrototypeReviews();
  const shared = {
    english,
    reviews,
    summary,
    scenario,
    reason,
    productName,
    onSignIn: () => onNavigate?.('login'),
  };

  return (
    <>
      <div {...surfaceProps} className={`${surfaceProps.className} ${styles.slot}`}>
        {variant === 'B' ? (
          <VariantB key={`${scenario}:${reason}`} {...shared} />
        ) : variant === 'C' ? (
          <VariantC key={`${scenario}:${reason}`} {...shared} />
        ) : (
          <VariantA key={`${scenario}:${reason}`} {...shared} />
        )}
      </div>
      <PrototypeBar
        element="C"
        variants={VARIANTS}
        controls={[
          { param: 'state', label: 'حالة الزبون', labelEn: 'Customer state', fallback: isLoggedIn ? 'eligible' : 'guest', options: PRODUCT_FORM_STATES },
          { param: 'reason', label: 'سبب الإخفاء', labelEn: 'Hide reason', fallback: 'personal_data', options: REASON_OPTIONS },
          { param: 'list', label: 'القائمة', labelEn: 'List', fallback: 'some', options: LIST_OPTIONS },
        ]}
        notes={{
          A: { ar: 'الملخّص والإفصاح أعلى القسم، ثم تقييمك، ثم القائمة. التقييم في الرأس رابط إلى القسم.', en: 'Summary and disclosure head the section, then your review, then the list. The header rating links to the section.' },
          B: { ar: 'عمود جانبي ثابت يجمع الملخّص (والتوزيع كمرشّح) وتقييمك؛ القائمة في العمود الرئيسي.', en: 'A sticky side column holds the summary (the breakdown filters the list) and your review; the list fills the main column.' },
          C: { ar: 'الملخّص في رأس الصفحة مع توزيع قابل للفتح؛ تقييمك مثبّت أعلى القائمة، والكتابة في نافذة.', en: 'The summary sits in the product header with an expandable breakdown; your review is pinned atop the list, and writing opens a dialog.' },
        }}
        carryParams={['state', 'reason', 'list']}
      />
    </>
  );
}

/* Own review: everything the signed-in customer sees about their review. */
function OwnReviewBody({ own, english, onSignIn, onEdit }) {
  if (!own.signedIn) {
    return (
      <div className={styles.prompt}>
        <p>{pick(english, COPY.signedOut)}</p>
        <Button variant="outline" size="sm" className="reviews-outline" icon={LogIn} onClick={onSignIn}>{pick(english, COPY.signIn)}</Button>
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
    return <OwnReviewCard mine={own.mine} sent={own.phase === 'sent'} english={english} onEdit={onEdit} />;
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
      max={PRODUCT_TEXT_MAX}
      submitLabel={pick(english, own.mine ? COPY.update : COPY.submit)}
    />
  );
}

function OwnReviewCard({ mine, sent, english, onEdit }) {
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
      <StatusNote status={mine.status} reason={mine.hidden_reason} english={english} />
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

function SummaryFigure({ summary, english, size = 'lg' }) {
  return (
    <div className={size === 'lg' ? styles.figure : `${styles.figure} ${styles.figureSm}`}>
      {summary.count ? <span className={styles.figureNumber}>{formatAverage(english, summary.average)}</span> : null}
      <span className={styles.figureMeta}>
        <Stars rating={summary.average} size={size === 'lg' ? 20 : 16} english={english} />
        <span className={styles.figureCount}>
          {summary.count ? `${reviewCountLabel(english, summary.count)}` : pick(english, COPY.noRatingsYet)}
        </span>
      </span>
    </div>
  );
}

/* ── Variant A: one stacked section. Summary, disclosure, your review, list. ── */
function VariantA({ english, reviews, summary, scenario, reason, onSignIn }) {
  const own = useOwnReviewPrototype(scenario, reason);
  return (
    <section id={SECTION_ID} tabIndex={-1} className={styles.aSection} aria-labelledby="reviews-a-title">
      <div className={styles.aTitle} id="reviews-a-title">
        <SectionHeader title={pick(english, COPY.sectionTitle)} align="start" />
      </div>
      <div className={styles.aSummary}>
        <SummaryFigure summary={summary} english={english} />
        <Distribution summary={summary} english={english} />
      </div>
      <Disclosure english={english} />

      <div className={styles.aOwn} id="your-review">
        <h3 className={styles.subTitle}>{pick(english, own.mine ? COPY.yourReview : COPY.formTitle)}</h3>
        <OwnReviewBody own={own} english={english} onSignIn={onSignIn} onEdit={own.startEdit} />
      </div>

      {reviews.length ? (
        <ul className={styles.list}>
          {reviews.map((review) => (
            <li key={`${review.author}-${review.submitted_at}`}>
              <PublicReviewCard review={review} english={english} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyReviews english={english} />
      )}
    </section>
  );
}

/* ── Variant B: sticky side column (summary as filter + your review), list beside it. ── */
function VariantB({ english, reviews, summary, scenario, reason, onSignIn }) {
  const own = useOwnReviewPrototype(scenario, reason);
  const [filter, setFilter] = useState(0);
  const shown = filter ? reviews.filter((r) => r.rating === filter) : reviews;
  return (
    <section id={SECTION_ID} tabIndex={-1} className={styles.bSection} aria-labelledby="reviews-b-title">
      <div className={styles.bTitle} id="reviews-b-title">
        <SectionHeader title={pick(english, COPY.sectionTitle)} align="start" />
      </div>
      <div className={styles.bGrid}>
        <aside className={styles.bAside}>
          <div className={styles.bPanel}>
            <SummaryFigure summary={summary} english={english} size="sm" />
            <Distribution summary={summary} english={english} selected={filter} onSelect={summary.count ? setFilter : undefined} compact />
            <Disclosure english={english} />
          </div>
          <div className={styles.bPanel} id="your-review" tabIndex={-1}>
            <h3 className={styles.subTitle}>{pick(english, own.mine ? COPY.yourReview : COPY.formTitle)}</h3>
            <OwnReviewBody own={own} english={english} onSignIn={onSignIn} onEdit={own.startEdit} />
          </div>
        </aside>
        <div className={styles.bMain}>
          {filter ? (
            <p className={styles.filterLine} role="status">
              {fill(pick(english, COPY.showingFiltered), { stars: starCountLabel(english, filter) })}
              <button type="button" className={styles.linkButton} onClick={() => setFilter(0)}>{pick(english, COPY.clearFilter)}</button>
            </p>
          ) : null}
          {reviews.length === 0 ? (
            <EmptyReviews english={english} />
          ) : shown.length === 0 ? (
            <p className={styles.muted}>{pick(english, COPY.noneForFilter)}</p>
          ) : (
            <ul className={styles.list}>
              {shown.map((review) => (
                <li key={`${review.author}-${review.submitted_at}`}>
                  <PublicReviewCard review={review} english={english} replyCollapsible />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

/* ── Variant C: summary lives in the header; your review pinned atop the list; writing in a dialog. ── */
function VariantC({ english, reviews, scenario, reason, onSignIn, productName }) {
  const own = useOwnReviewPrototype(scenario, reason);
  const [dialogOpen, setDialogOpen] = useState(scenario === 'sending' || scenario === 'error');
  const writing = own.phase === 'editing' || own.phase === 'sending' || own.phase === 'error';
  const canWrite = own.signedIn && own.eligible;

  const openWriter = () => {
    if (own.mine) own.startEdit();
    setDialogOpen(true);
  };
  const closeWriter = () => {
    // Closing while sending leaves the send running; the pinned card shows the result.
    if (own.mine && own.phase !== 'sending') own.cancelEdit();
    setDialogOpen(false);
  };
  const open = dialogOpen && writing;

  return (
    <section id={SECTION_ID} tabIndex={-1} className={styles.cSection} aria-labelledby="reviews-c-title">
      <div className={styles.cHead}>
        <div id="reviews-c-title">
          <SectionHeader title={pick(english, COPY.sectionTitle)} align="start" />
        </div>
        {canWrite && !own.mine ? (
          <Button variant="primary" icon={PenLine} onClick={openWriter}>{pick(english, COPY.writeReview)}</Button>
        ) : null}
      </div>
      <Disclosure english={english} tone="band" />

      <div className={styles.cPinned} id="your-review">
        {!own.signedIn || !own.eligible ? (
          <OwnReviewBody own={own} english={english} onSignIn={onSignIn} onEdit={openWriter} />
        ) : own.mine ? (
          <div className={styles.cPinnedCard}>
            <h3 className={styles.subTitle}>{pick(english, COPY.yourReview)}</h3>
            <OwnReviewCard mine={own.mine} sent={own.phase === 'sent'} english={english} onEdit={openWriter} />
          </div>
        ) : null}
      </div>

      {reviews.length ? (
        <ul className={styles.list}>
          {reviews.map((review) => (
            <li key={`${review.author}-${review.submitted_at}`}>
              <PublicReviewCard review={review} english={english} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyReviews english={english} />
      )}

      <ReviewDialog
        open={open}
        onClose={closeWriter}
        english={english}
        title={pick(english, own.mine ? COPY.edit : COPY.formTitle)}
        subtitle={productName}
      >
        <ReviewDraftForm
          english={english}
          draft={own.draft}
          onDraftChange={own.setDraft}
          onSubmit={own.submit}
          onCancel={closeWriter}
          phase={own.phase}
          fieldError={own.fieldError}
          max={PRODUCT_TEXT_MAX}
          submitLabel={pick(english, own.mine ? COPY.update : COPY.submit)}
          rows={6}
        />
        <p className={styles.dialogNote}>{pick(english, COPY.pendingNote)}</p>
      </ReviewDialog>
    </section>
  );
}

// Native <dialog>: it stays inside the themed surface (so dark mode applies),
// traps focus and closes on Escape by itself.
function ReviewDialog({ open, onClose, english, title, subtitle, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.dialogInner}>
        <div className={styles.dialogHead}>
          <div>
            <h2 id={titleId} className={styles.dialogTitle}>{title}</h2>
            {subtitle ? <p className={styles.dialogSubtitle}>{subtitle}</p> : null}
          </div>
          <button type="button" className={styles.dialogClose} onClick={onClose} aria-label={english ? 'Close' : 'إغلاق'}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
