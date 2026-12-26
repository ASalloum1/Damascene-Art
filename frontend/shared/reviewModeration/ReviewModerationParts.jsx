// Parts of the review moderation board: status and deadline chips, the review text,
// the public reply (view and composer), the conversation composer, the summary cards
// and the moderation log. Each app passes its own UI kit (Button, Badge, TextArea…),
// as CouponsWorkspace does.

import { inlineValue } from '../inlineValue.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import {
  AlarmClock, Clock3, Eye, EyeOff, History, MessageCircle, MessageSquareOff, MessageSquareReply,
  MessageSquareText, PencilLine, RotateCcw, Sparkles, Star, Store, Trash2, Zap,
} from 'lucide-react';
import SendIcon from '../SendIcon.jsx';
import {
  queueFilterLabel,
  actorLabel,
  deadlineLabel,
  deadlineState,
  eventLabel,
  formatDateTime,
  localDigits,
  moderationCopy,
  reasonLabel,
  replyVisibilityHint,
  reviewKey,
  reviewSubject,
  spanText,
  timeAgo,
  validatePublicReply,
} from './reviewModerationModel.js';
import { useReviewRules } from './reviewRulesContext.js';
import LoadFailure from '../LoadFailure.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import look from '../tabLook.module.css';
import { useUnsavedChanges } from '../unsavedChanges.js';
import styles from './ReviewModeration.module.css';

const STATUS_VARIANT = { published: 'success', pending: 'warning', rejected: 'danger' };

export function ReviewStars({ rating, english, size = 14 }) {
  const copy = moderationCopy(english);
  const value = Number(rating || 0);
  return (
    <span className={styles.stars} role="img" aria-label={copy.rating(localDigits(value, english))}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} size={size} strokeWidth={1.8} aria-hidden="true" className={s <= value ? styles.starOn : styles.starOff} />
      ))}
    </span>
  );
}

/** Status badge; a hidden review carries its reason in the same badge. */
export function StatusBadge({ review, english, ui }) {
  const { Badge } = ui;
  const copy = moderationCopy(english);
  const hiddenReason = review.status === 'rejected' && review.moderation?.reason;
  const text = hiddenReason ? copy.hiddenBecause(reasonLabel(review.moderation.reason, english)) : copy.status[review.status] ?? review.status_label;
  return <Badge text={text} variant={STATUS_VARIANT[review.status] ?? 'default'} />;
}

/** The 72-hour clock, the overdue badge, or the auto-published marker. */
export function DeadlineChip({ review, english, now, showAutoIn = false }) {
  const copy = moderationCopy(english);
  const rules = useReviewRules();
  const state = deadlineState(review, now);
  if (state.kind === 'decided') return null;
  const Icon = state.kind === 'auto' ? Zap : state.kind === 'overdue' ? AlarmClock : Clock3;
  const autoIn = state.autoIn === null ? null : copy.autoIn(spanText(state.autoIn, english));
  const dueAt = formatDateTime(review.decision_due_at, english);
  const title = state.kind === 'auto' ? copy.autoPublishedHint(rules.auto_publish_days) : autoIn ? `${autoIn} · ${dueAt}` : dueAt;
  return (
    <span className={styles.deadline} data-tone={state.tone} title={title}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      <span>{deadlineLabel(state, english)}</span>
      {showAutoIn && autoIn && state.kind === 'overdue' ? (
        <span className={styles.deadlineSub}>· {autoIn}</span>
      ) : null}
    </span>
  );
}

export function EditedMarker({ review, english }) {
  if (!review.edited_at) return null;
  const copy = moderationCopy(english);
  return (
    <span className={styles.edited} title={copy.editedHint}>
      <PencilLine size={12} aria-hidden="true" />
      {copy.edited} · {timeAgo(review.edited_at, english)}
    </span>
  );
}

export function SourceLabel({ review, english }) {
  const copy = moderationCopy(english);
  return review.source === 'customer'
    ? <span className={styles.source}><Store size={12} aria-hidden="true" />{copy.storeExperience}</span>
    : <span className={styles.source}>{review.source === 'product' && review.product ? <bdi>{review.product}</bdi> : reviewSubject(review, english)}</span>;
}

/** Customer text, never edited. Long text folds behind «اقرأ الكل». */
export function ReviewText({ text, english, clamp = 3 }) {
  const copy = moderationCopy(english);
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!text) return null;
  const long = text.length > 160;
  return (
    <div className={styles.textWrap}>
      <p id={id} className={styles.text} data-clamped={long && !open ? 'true' : undefined} style={{ '--clamp': clamp }} dir="auto">{text}</p>
      {long ? (
        <button type="button" className={styles.linkBtn} aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          {open ? copy.readLess : copy.readMore}
        </button>
      ) : null}
    </div>
  );
}

/** Who decided and when, under a decided review. */
export function DecisionLine({ review, english }) {
  const copy = moderationCopy(english);
  const m = review.moderation;
  if (!m || review.status === 'pending') return null;
  const when = timeAgo(m.at, english);
  return (
    <p className={styles.decision} data-action={m.action}>
      {m.action === 'hidden' ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
      {m.action === 'hidden' ? inlineValue(copy.hiddenBy, <bdi>{m.by}</bdi>, when) : inlineValue(copy.publishedBy, <bdi>{m.by}</bdi>, when)}
    </p>
  );
}

/** The store's public reply as it appears under the review. */
export function PublicReplyView({ reply, english, clamp }) {
  const copy = moderationCopy(english);
  if (!reply) return null;
  return (
    <div className={styles.reply}>
      <p className={styles.replyHead}>
        <MessageSquareReply size={14} aria-hidden="true" />
        <span>{copy.publicReplyTitle}</span>
        <span className={styles.replyMeta}>{inlineValue(copy.publicReplyBy, <bdi>{reply.by}</bdi>, timeAgo(reply.at, english))}</span>
      </p>
      <ReviewText text={reply.text} english={english} clamp={clamp ?? 4} />
    </div>
  );
}

/** Compose or edit the public reply. Shows its own counter in the page language. */
export function PublicReplyComposer({ review, english, ui, saving, serverError, onSubmit, onCancel, label }) {
  const { Button, TextArea } = ui;
  const copy = moderationCopy(english);
  const { public_reply_max: max } = useReviewRules();
  const [text, setText] = useState(review.public_reply?.text ?? '');
  const [error, setError] = useState('');
  const editing = Boolean(review.public_reply);
  const length = text.trim().length;
  const edited = text !== (review.public_reply?.text ?? '');
  const { requestClose } = useUnsavedChanges(edited, onCancel);
  const form = useRef(null);
  // The box opens because somebody pressed «reply», so what they type next belongs in it.
  useEffect(() => { form.current.querySelector('textarea')?.focus(); }, []);

  function submit(event) {
    event.preventDefault();
    const problem = validatePublicReply(text, english, max);
    if (problem) {
      setError(problem);
      focusFirstInvalid(form);
      return;
    }
    onSubmit(text.trim());
  }

  return (
    <form ref={form} className={styles.composer} onSubmit={submit} noValidate data-edited={edited}>
      <TextArea
        label={label ?? copy.publicReplyTitle}
        value={text}
        onChange={(event) => {
          setText(event.target.value.slice(0, max));
          if (error) setError('');
        }}
        rows={4}
        disabled={saving}
        error={error || serverError || undefined}
        placeholder={copy.publicReplyPlaceholder}
      />
      <div className={styles.composerFoot}>
        <p className={styles.hint}>{replyVisibilityHint(review, english)}</p>
        <span className={styles.counter} data-full={length >= max ? 'true' : undefined}>
          {localDigits(copy.counter(length, max), english)}
        </span>
      </div>
      <div className={styles.composerActions}>
        <Button variant="ghost" size="sm" onClick={requestClose} disabled={saving}>{copy.cancel}</Button>
        <Button type="submit" variant="primary" size="sm" icon={SendIcon} loading={saving}>
          {editing ? copy.publicReplyUpdate : copy.publicReplySave}
        </Button>
      </div>
    </form>
  );
}

/**
 * Start a private support conversation from a review. Same channel as the chat a
 * customer opens from their account: the message lands in their Messages page.
 */
export function ConversationComposer({ review, english, ui, saving, serverError, onSubmit, onCancel }) {
  const { Button, InputField, TextArea } = ui;
  const copy = moderationCopy(english);
  const { conversation_subject_max: subjectMax, conversation_body_max: bodyMax } = useReviewRules();
  const [firstSubject] = useState(() => copy.conversationSubjectFor(reviewSubject(review, english)));
  const [subject, setSubject] = useState(firstSubject);
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState({});
  const edited = Boolean(body.trim()) || subject !== firstSubject;
  const { requestClose } = useUnsavedChanges(edited, onCancel);
  const form = useRef(null);

  function submit(event) {
    event.preventDefault();
    const missing = {
      subject: subject.trim() ? '' : copy.conversationSubjectMissing,
      body: body.trim() ? '' : copy.conversationBodyMissing,
    };
    setErrors(missing);
    if (missing.subject || missing.body) {
      focusFirstInvalid(form);
      return;
    }
    onSubmit({ subject: subject.trim(), body: body.trim() });
  }

  return (
    <form ref={form} className={styles.composer} onSubmit={submit} noValidate data-edited={edited}>
      <InputField
        label={copy.conversationSubject}
        value={subject}
        onChange={(event) => { setSubject(event.target.value.slice(0, subjectMax)); setErrors((prev) => ({ ...prev, subject: '' })); }}
        disabled={saving}
        error={errors.subject || undefined}
      />
      <TextArea
        label={copy.conversationBody}
        value={body}
        onChange={(event) => { setBody(event.target.value.slice(0, bodyMax)); setErrors((prev) => ({ ...prev, body: '' })); }}
        rows={4}
        disabled={saving}
        error={errors.body || serverError || undefined}
        placeholder={copy.conversationPlaceholder}
      />
      <div className={styles.composerActions}>
        <Button variant="ghost" size="sm" onClick={requestClose} disabled={saving}>{copy.cancel}</Button>
        <Button type="submit" variant="primary" size="sm" icon={MessageCircle} loading={saving}>{copy.conversationSend}</Button>
      </div>
    </form>
  );
}

/**
 * The page's figures: one card with the average, the reviews awaiting a decision and
 * the total, and (admin) a smaller card with the star distribution as five thin bars.
 * Replaces the tall stat cards and the distribution card (owner, 2026-12-10).
 */
export function ReviewSummaryStrip({ summary, english, showDistribution = true }) {
  const copy = moderationCopy(english);
  const stats = [
    { key: 'average', icon: Star, tone: 'gold', value: localDigits(summary.average.toFixed(1), english), of: localDigits(5, english), label: copy.summaryAverage },
    { key: 'pending', icon: Clock3, tone: 'warning', value: localDigits(summary.pending, english), label: copy.summaryNew },
    { key: 'total', icon: MessageSquareText, tone: 'info', value: localDigits(summary.total, english), label: copy.summaryTotal },
  ];
  return (
    <div className={styles.summaryPair} data-wide={showDistribution ? 'true' : undefined}>
      <section className={styles.summary} aria-label={english ? 'Review figures' : 'أرقام التقييمات'}>
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.key} className={styles.summaryStat}>
              <span className={styles.summaryIcon} data-tone={stat.tone}><Icon size={24} aria-hidden="true" /></span>
              <span className={styles.summaryText}>
                <span className={styles.summaryValue}>
                  {stat.value}
                  {stat.of ? <span className={styles.summaryOf}> / {stat.of}</span> : null}
                </span>
                <span className={styles.summaryLabel}>{stat.label}</span>
              </span>
            </div>
          );
        })}
      </section>
      {showDistribution ? (
        <section className={styles.distCard} aria-labelledby="rm-dist-title">
          <h2 id="rm-dist-title" className={styles.distTitle}>{copy.summaryDistribution}</h2>
          <dl className={styles.dist}>
            {summary.dist.map((row) => (
              <div key={row.stars} className={styles.distRow}>
                <dt className={styles.distStars}>{localDigits(row.stars, english)}<Star size={10} aria-hidden="true" className={styles.starOn} /></dt>
                <dd className={styles.distBar} data-stars={row.stars}><span style={{ inlineSize: `${row.pct}%` }} /></dd>
                <dd className={styles.distPct}>{localDigits(`${row.pct}%`, english)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}

const EVENT_ICON = {
  hidden: EyeOff,
  published: Eye,
  returned_to_review: RotateCcw,
  auto_published: Zap,
  reply_added: MessageSquareText,
  reply_updated: MessageSquareText,
  reply_removed: MessageSquareOff,
  customer_edit: PencilLine,
  submitted: Sparkles,
};

/** One review's moderation log: who hid or published it, when and why. */
export function ModerationLog({ review, api, english }) {
  const copy = moderationCopy(english);
  const [state, setState] = useState({ status: 'loading', events: [] });
  const [attempt, setAttempt] = useState(0);
  // The reply's time has whole seconds, so an edit in the same second as the
  // reply it changes keeps the time; its text tells the two apart.
  const refreshKey = `${reviewKey(review)}|${review.status}|${review.moderation?.at ?? ''}|${review.public_reply?.at ?? ''}|${review.public_reply?.text ?? ''}`;

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ status: 'loading', events: prev.events }));
    api.events(review.source, review.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', events: data?.events ?? [] });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ModerationLog: loading events failed', { source: review.source, reviewId: review.id, error: error?.message });
        setState({ status: 'error', events: [], error });
      });
    return () => controller.abort();
    // refreshKey covers the review fields that add events.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, attempt, api]);

  if (state.status === 'error') {
    return (
      <LoadFailure
        inPanel
        compact
        title={copy.logError}
        cause={apiErrorMessage(state.error, { lang: english ? 'en' : 'ar' })}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }
  if (state.status === 'loading' && state.events.length === 0) {
    return (
      <div className={styles.logSkeleton} role="status" aria-label={copy.logLoading}>
        <span /><span /><span />
      </div>
    );
  }
  if (state.events.length === 0) {
    return (
      <p className={styles.logState}>
        <History size={16} aria-hidden="true" />
        <span>{copy.logEmpty}</span>
      </p>
    );
  }
  return (
    <ol className={styles.log} aria-label={copy.log} aria-busy={state.status === 'loading'}>
      {state.events.map((event, index) => {
        const Icon = EVENT_ICON[event.action] ?? History;
        return (
          <li key={`${event.action}-${event.at}-${index}`} className={styles.logItem} data-action={event.action}>
            <span className={styles.logIcon}><Icon size={14} aria-hidden="true" /></span>
            <span className={styles.logBody}>
              <span className={styles.logLabel}>{eventLabel(event, english)}</span>
              <span className={styles.logMeta}>
                <bdi>{actorLabel(event.actor, english)}</bdi> · <time dateTime={event.at} title={formatDateTime(event.at, english)}>{timeAgo(event.at, english)}</time>
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Confirms removing the public reply, in the review dialogs' theme. */
export function RemoveReplyDialog({ english, ui, saving, serverError, onClose, onConfirm }) {
  const { ConfirmModal } = ui;
  const copy = moderationCopy(english);
  return (
    <ConfirmModal
      isOpen
      focusCancel
      onClose={onClose}
      onConfirm={onConfirm}
      loading={saving}
      title={copy.publicReplyRemoveTitle}
      icon={Trash2}
      message={copy.publicReplyRemoveMessage}
      cancelLabel={copy.cancel}
      confirmLabel={copy.publicReplyRemove}
    >
      {serverError ? <p className={styles.dialogError} data-review-moderation="" role="alert">{serverError}</p> : null}
    </ConfirmModal>
  );
}

/** List-level loading, empty and error states. */
export function ListState({ status, error, english, ui, onRetry }) {
  const { EmptyState } = ui;
  const copy = moderationCopy(english);
  if (status === 'error') {
    return (
      <LoadFailure
        title={copy.listError}
        cause={apiErrorMessage(error ?? undefined, { lang: english ? 'en' : 'ar' })}
        onRetry={onRetry}
      />
    );
  }
  if (status === 'loading') {
    return (
      <div className={styles.listState} role="status">
        <EmptyState icon={Star} title={copy.listLoading} />
      </div>
    );
  }
  return (
    <div className={styles.listState}>
      <EmptyState icon={Star} title={copy.listEmpty} description={copy.listEmptyHint} />
    </div>
  );
}

/** Segmented queue filter for a toolbar: need a decision, overdue, all. */
export function QueueFilter({ value, onChange, counts, english, keys }) {
  return (
    <div className={styles.filters} role="group" aria-label={english ? 'Show' : 'عرض'}>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          className={`${styles.filter} ${look.chip}`}
          aria-pressed={value === key}
          data-tone={key === 'overdue' && counts.overdue > 0 ? 'danger' : undefined}
          onClick={() => onChange(key)}
        >
          {queueFilterLabel(key, english)}
          <span className={`${styles.filterCount} ${look.count}`}>{localDigits(counts[key], english)}</span>
        </button>
      ))}
    </div>
  );
}
