// Building blocks shared by the review surfaces (product page, store rating,
// «تقييماتي»). None of them owns a page layout.
import { Fragment, useId, useRef, useState } from 'react';
import { Star, CheckCircle2, Clock3, EyeOff, ShieldCheck, Store, ChevronDown } from 'lucide-react';
import { StoreName } from '../../../../shared/StoreBrand.jsx';
import { Button } from '../Button.jsx';
import {
  COPY,
  DISCLOSURE,
  HIDE_REASONS,
  RATING_WORDS,
  STATUS_LABELS,
  fill,
  formatDate,
  formatNumber,
  pick,
  starCountLabel,
  starsLabel,
} from './reviewCopy.js';
import './reviewsTheme.css';
import styles from './ReviewParts.module.css';

/** `text` with an element in each `{name}` place: a value that keeps its own direction. */
export function Sentence({ text, parts }) {
  return text.split(/\{(\w+)\}/).map((piece, index) => <Fragment key={index}>{index % 2 ? parts[piece] : piece}</Fragment>);
}

export function Stars({ rating, size = 16, english }) {
  return (
    <span className={styles.stars} role="img" aria-label={starsLabel(english, rating)}>
      {[1, 2, 3, 4, 5].map((n) => {
        const fraction = Math.max(0, Math.min(1, rating - (n - 1)));
        return (
          <span key={n} className={styles.starCell} style={{ width: size, height: size }}>
            <Star size={size} className={styles.starEmpty} strokeWidth={1.5} aria-hidden="true" />
            {fraction > 0 ? (
              <span className={styles.starFill} style={{ width: `${fraction * 100}%` }}>
                <Star size={size} strokeWidth={1.5} aria-hidden="true" />
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

export function StarPicker({ value, onChange, english, disabled = false, size = 28, labelId, invalid = false, describedBy }) {
  const [hover, setHover] = useState(0);
  const groupRef = useRef(null);
  const shown = hover || value;

  function focusValue(next) {
    onChange(next);
    groupRef.current?.querySelector(`[data-value="${next}"]`)?.focus();
  }

  function onKeyDown(event) {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const up = rtl ? 'ArrowLeft' : 'ArrowRight';
    const down = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === up || event.key === 'ArrowUp') {
      event.preventDefault();
      focusValue(Math.min(5, (value || 0) + 1));
    } else if (event.key === down || event.key === 'ArrowDown') {
      event.preventDefault();
      focusValue(Math.max(1, (value || 2) - 1));
    }
  }

  return (
    <div className={styles.pickerRow}>
      <div
        ref={groupRef}
        className={styles.picker}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onMouseLeave={() => setHover(0)}
        onKeyDown={onKeyDown}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            data-value={n}
            aria-checked={value === n}
            aria-label={`${starCountLabel(english, n)}, ${pick(english, RATING_WORDS[n])}`}
            tabIndex={value ? (value === n ? 0 : -1) : n === 1 ? 0 : -1}
            className={styles.pickerStar}
            data-filled={shown >= n ? 'true' : 'false'}
            onClick={() => onChange(n)}
            onMouseEnter={() => setHover(n)}
            disabled={disabled}
          >
            <Star size={size} strokeWidth={1.5} aria-hidden="true" />
          </button>
        ))}
      </div>
      <span className={styles.pickerWord} aria-hidden="true">
        {shown ? pick(english, RATING_WORDS[shown]) : ''}
      </span>
    </div>
  );
}

export function Distribution({ summary, english, selected = 0, onSelect, compact = false }) {
  return (
    <ul className={compact ? `${styles.distribution} ${styles.distributionCompact}` : styles.distribution}>
      {[5, 4, 3, 2, 1].map((n) => {
        const count = summary.distribution[n] ?? 0;
        const share = summary.count ? count / summary.count : 0;
        const label = starCountLabel(english, n);
        const content = (
          <>
            <span className={styles.distLabel}>
              {formatNumber(english, n)}
              <Star size={12} strokeWidth={1.5} aria-hidden="true" className={styles.distStar} />
            </span>
            <span className={styles.distTrack} aria-hidden="true">
              <span className={styles.distBar} style={{ width: `${share * 100}%` }} />
            </span>
            <span className={styles.distCount}>{formatNumber(english, count)}</span>
          </>
        );
        return (
          <li key={n}>
            {onSelect ? (
              <button
                type="button"
                className={styles.distRow}
                aria-pressed={selected === n}
                disabled={count === 0}
                onClick={() => onSelect(selected === n ? 0 : n)}
                aria-label={`${label}: ${formatNumber(english, count)}`}
              >
                {content}
              </button>
            ) : (
              <div className={styles.distRow} aria-label={`${label}: ${formatNumber(english, count)}`} role="group">
                {content}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Disclosure({ english }) {
  return (
    <p className={styles.disclosure}>
      <ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" className={styles.disclosureIcon} />
      <span>{pick(english, DISCLOSURE)}</span>
    </p>
  );
}

export function StoreReply({ reply, english, collapsible = false }) {
  const [open, setOpen] = useState(!collapsible);
  const regionId = useId();
  if (!reply) return null;
  const body = (
    <div className={styles.reply} id={regionId}>
      <p className={styles.replyHead}>
        <span className={styles.replyMark} aria-hidden="true"><Store size={13} strokeWidth={1.8} /></span>
        <strong><Sentence text={pick(english, COPY.storeReply)} parts={{ store: <StoreName /> }} /></strong>
        <time className={styles.replyDate} dateTime={reply.replied_at}>{formatDate(english, reply.replied_at)}</time>
      </p>
      <p className={styles.replyText} dir="auto">{reply.text}</p>
    </div>
  );
  if (!collapsible) return body;
  return (
    <div className={styles.replyToggleWrap}>
      <button
        type="button"
        className={styles.replyToggle}
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((v) => !v)}
      >
        <Store size={14} strokeWidth={1.8} aria-hidden="true" />
        {pick(english, open ? COPY.hideReply : COPY.showReply)}
        <ChevronDown size={14} aria-hidden="true" className={open ? styles.chevronOpen : styles.chevron} />
      </button>
      {open ? body : null}
    </div>
  );
}

const STATUS_ICONS = { published: CheckCircle2, pending: Clock3, hidden: EyeOff };

export function StatusPill({ status, english }) {
  const Icon = STATUS_ICONS[status];
  return (
    <span className={styles.status} data-status={status}>
      <Icon size={13} strokeWidth={2} aria-hidden="true" />
      {pick(english, STATUS_LABELS[status])}
    </span>
  );
}

// `rules` holds the moderation periods the server sent with the review (decision_hours, auto_publish_days).
export function StatusNote({ status, reason, rules, english }) {
  if (status === 'pending') {
    return (
      <p className={styles.statusNote}>
        {fill(pick(english, COPY.pendingNote), {
          hours: formatNumber(english, rules.decision_hours),
          days: formatNumber(english, rules.auto_publish_days),
        })}
      </p>
    );
  }
  if (status === 'hidden') {
    return (
      <p className={styles.statusNote} data-status="hidden">
        {fill(pick(english, COPY.hiddenNote), { reason: `«${pick(english, HIDE_REASONS[reason] ?? COPY.otherReason)}»` })}
      </p>
    );
  }
  return <p className={styles.statusNote}>{pick(english, COPY.publishedNote)}</p>;
}

// The public card keeps the product page's existing review card look.
export function PublicReviewCard({ review, english, replyCollapsible = false }) {
  return (
    <article className={styles.reviewCard}>
      <div className={styles.reviewHeader}>
        <div>
          <p className={styles.reviewName}>{review.author != null ? <bdi>{review.author}</bdi> : pick(english, COPY.anonymous)}</p>
          <Stars rating={review.rating} size={14} english={english} />
        </div>
        <time className={styles.reviewDate} dateTime={review.submitted_at}>{formatDate(english, review.submitted_at)}</time>
      </div>
      {review.text ? <p className={styles.reviewText} dir="auto">{review.text}</p> : null}
      <StoreReply reply={review.reply} english={english} collapsible={replyCollapsible} />
    </article>
  );
}

// `errorBody` replaces the generic line under a failed send when the server said why.
export function ReviewDraftForm({ english, draft, onDraftChange, onSubmit, onCancel, phase, fieldError, errorBody, max, submitLabel }) {
  const baseId = useId();
  const sending = phase === 'sending';
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className={styles.formField}>
        <span id={`${baseId}-stars`} className={styles.formLabel}>{pick(english, COPY.yourRating)}</span>
        <StarPicker
          value={draft.rating}
          onChange={(rating) => onDraftChange({ ...draft, rating })}
          english={english}
          disabled={sending}
          labelId={`${baseId}-stars`}
          invalid={fieldError === 'rating'}
          describedBy={fieldError === 'rating' ? `${baseId}-rating-error` : undefined}
        />
        {fieldError === 'rating' ? (
          <p id={`${baseId}-rating-error`} className={styles.fieldError} role="alert">{pick(english, COPY.ratingRequired)}</p>
        ) : null}
      </div>
      <div className={styles.formField}>
        <label htmlFor={`${baseId}-text`} className={styles.formLabel}>{pick(english, COPY.textLabel)}</label>
        <textarea
          id={`${baseId}-text`}
          className={styles.textarea}
          dir="auto"
          rows={4}
          maxLength={max}
          value={draft.text}
          placeholder={pick(english, COPY.textPlaceholder)}
          onChange={(event) => onDraftChange({ ...draft, text: event.target.value })}
          disabled={sending}
          aria-describedby={`${baseId}-count`}
        />
        <span id={`${baseId}-count`} className={styles.counter}>
          {formatNumber(english, draft.text.length)} / {formatNumber(english, max)}
        </span>
      </div>
      {phase === 'error' ? (
        <div className={styles.formError} role="alert">
          <strong>{pick(english, COPY.errorTitle)}</strong>
          <span>{errorBody ?? pick(english, COPY.errorBody)}</span>
        </div>
      ) : null}
      <div className={styles.formActions}>
        <Button type="submit" variant="primary" loading={sending}>
          {sending ? pick(english, COPY.sending) : phase === 'error' ? pick(english, COPY.retry) : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={sending}>
            {pick(english, COPY.cancel)}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
