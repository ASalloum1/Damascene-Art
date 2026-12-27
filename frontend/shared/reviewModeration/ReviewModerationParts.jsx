// Parts of the review pages: the stars, the state with its deadline, the public reply (view and composer), the
// conversation composer, the page's figures and the moderation log.

import { inlineValue } from '../inlineValue.jsx';
import { useEffect, useRef, useState } from 'react';
import {
  ClockAlert, Eye, EyeOff, History, MessageCircle, MessageSquareOff, MessageSquareText, PencilLine, RotateCcw, Sparkles, Star, Trash2, Zap,
} from 'lucide-react';
import SendIcon from '../SendIcon.jsx';
import {
  HIDE_REASONS,
  actorLabel,
  customerName,
  deadlineLabel,
  deadlineState,
  decidedAt,
  eventLabel,
  formatDateTime,
  localDigits,
  moderationCopy,
  queueFilterLabel,
  reasonHint,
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
import { countWords } from '../countWords.mjs';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { fullDateText } from '../staffDateTime.mjs';
import look from '../tabLook.module.css';
import ActionMenu from '../ui/ActionMenu.jsx';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import ConfirmModal from '../ui/ConfirmModal.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import InputField from '../ui/InputField.jsx';
import Peek from '../ui/Peek.jsx';
import TextArea from '../ui/TextArea.jsx';
import { useUnsavedChanges } from '../unsavedChanges.js';
import styles from './ReviewModeration.module.css';

const STATUS_VARIANT = { published: 'success', rejected: 'danger' };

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

/** Whose turn it is and until when; for a decided review its state and the day it got it. */
export function ReviewState({ review, english, now }) {
  const copy = moderationCopy(english);
  const rules = useReviewRules();
  const state = deadlineState(review, now);
  if (review.status === 'pending') {
    const autoIn = state.autoIn === null ? null : copy.autoIn(spanText(state.autoIn, english));
    return (
      <span className={styles.state} title={`${copy.dueHint}: ${formatDateTime(review.decision_due_at, english)}`}>
        {state.kind === 'overdue'
          ? <><strong className={styles.late}><ClockAlert size={14} strokeWidth={2} aria-hidden="true" />{deadlineLabel(state, english)}</strong>{autoIn ? <small>{autoIn}</small> : null}</>
          : <Badge text={deadlineLabel(state, english)} variant="warning" />}
      </span>
    );
  }
  const reason = review.status === 'rejected' && review.moderation?.reason;
  const text = state.kind === 'auto' ? copy.autoPublished
    : reason ? copy.hiddenBecause(reasonLabel(reason, english)) : copy.status[review.status] ?? review.status_label;
  const at = decidedAt(review);
  return (
    <span className={styles.state} title={state.kind === 'auto' ? copy.autoPublishedHint(rules.auto_publish_days) : undefined}>
      <Badge text={text} variant={STATUS_VARIANT[review.status] ?? 'default'} />
      {at ? <small><time dateTime={at} title={formatDateTime(at, english)}>{fullDateText(at)}</time></small> : null}
    </span>
  );
}

export function EditedMarker({ review, english }) {
  if (!review.edited_at) return null;
  const copy = moderationCopy(english);
  return (
    <span className={styles.edited} title={copy.editedHint}>
      <PencilLine size={14} aria-hidden="true" />
      {copy.edited} {timeAgo(review.edited_at, english)}
    </span>
  );
}

/** Hiding needs one of the listed reasons (ADR 0031), so its button asks for the reason and the choice hides. */
export function HideMenu({ review, english, look: buttonLook, size, disabled, onHide }) {
  const copy = moderationCopy(english);
  return (
    <ActionMenu
      text={copy.hide}
      label={copy.hideOf(customerName(review, english))}
      title={copy.hideReasonLegend}
      look={buttonLook}
      size={size}
      disabled={disabled}
      actions={HIDE_REASONS.map((reason) => ({
        label: reasonLabel(reason, english), hint: reasonHint(reason, english), onClick: () => onHide(reason),
      }))}
    />
  );
}

/** The store's public reply as it appears under the review. */
export function PublicReplyView({ reply, english }) {
  const copy = moderationCopy(english);
  return (
    <div className={styles.reply}>
      <p dir="auto">{reply.text}</p>
      <small>{inlineValue(copy.publicReplyBy, <bdi>{reply.by}</bdi>, timeAgo(reply.at, english))}</small>
    </div>
  );
}

/** Compose or edit the public reply. Shows its own counter in the page language. */
export function PublicReplyComposer({ review, english, saving, serverError, onSubmit, onCancel, label }) {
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
export function ConversationComposer({ review, english, saving, serverError, onSubmit, onCancel }) {
  const copy = moderationCopy(english);
  const { conversation_subject_max: subjectMax, conversation_body_max: bodyMax } = useReviewRules();
  const [firstSubject] = useState(() => copy.conversationSubjectFor(reviewSubject(review, english)));
  const [subject, setSubject] = useState(firstSubject);
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState({});
  const edited = Boolean(body.trim()) || subject !== firstSubject;
  const { requestClose } = useUnsavedChanges(edited, onCancel);
  const form = useRef(null);
  // The subject is written already, so the message is what is left to type.
  useEffect(() => { form.current.querySelector('textarea')?.focus(); }, []);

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

/** The average and the number of the reviews; for the Admin it opens into the five kinds of stars. */
export function ReviewFigures({ summary, english, showDistribution = false }) {
  const copy = moderationCopy(english);
  if (!summary.total) return null;
  const figures = (
    <span className={styles.figures}>
      <Star size={16} strokeWidth={1.75} aria-hidden="true" className={styles.starOn} />
      <strong>{summary.average.toFixed(1)}</strong>
      <span>{english ? 'of 5' : 'من 5'} · {countWords('review', summary.total, english ? 'en' : 'ar')}</span>
    </span>
  );
  if (!showDistribution) return figures;
  return (
    <Peek
      name={copy.summaryDistribution}
      parts={summary.dist.map(({ stars, count, pct }) => ({
        key: stars,
        label: <span className={styles.distStars}>{stars}<Star size={14} aria-hidden="true" className={styles.starOn} /></span>,
        value: <span className={styles.dist}><span className={styles.distBar} aria-hidden="true"><span style={{ inlineSize: `${pct}%` }} /></span><bdi dir="ltr">{pct}%</bdi><small>{count}</small></span>,
      }))}
    >
      {figures}
    </Peek>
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
            <span className={styles.logIcon}><Icon size={16} strokeWidth={1.75} aria-hidden="true" /></span>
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

/** Confirms removing the public reply. */
export function RemoveReplyDialog({ english, saving, serverError, onClose, onConfirm }) {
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
      {serverError ? <p className={styles.error} role="alert">{serverError}</p> : null}
    </ConfirmModal>
  );
}

/** The list while it loads, when it failed, and before the first review. */
export function ListState({ status, error, english, onRetry }) {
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
  return <div role="status"><EmptyState icon={Star} title={status === 'loading' ? copy.listLoading : copy.listEmpty} /></div>;
}

/** Which reviews the list shows: those that need a decision, the late ones, or by what was decided. */
export function QueueFilter({ value, onChange, counts, english, keys }) {
  return (
    <div className={styles.filters} role="group" aria-label={english ? 'Show' : 'عرض'}>
      {keys.map((key) => (
        <button key={key} type="button" className={look.chip} aria-pressed={value === key} onClick={() => onChange(key)}>
          {queueFilterLabel(key, english)}
          <span className={look.count}>{localDigits(counts[key], english)}</span>
        </button>
      ))}
    </div>
  );
}
