// Variant A, «كل شيء على البطاقة»: the review cards stay as they are and gain the
// moderation parts in place. The reason is picked in the existing modal style, the
// public reply is composed inside the card, and the log unfolds under the card.
//
// Room for #238 (review analysis): its sentiment filter joins the toolbar after the
// queue filter; its sentiment badge joins the badge cluster in each card header.

import { useMemo, useState } from 'react';
import { Check, EyeOff, History, Mail, MessageSquareReply, PencilLine, Trash2 } from 'lucide-react';
import {
  HIDE_REASONS, canReplyPublicly, matchesQueueFilter, moderationCopy, queueCounts, reasonHint, reasonLabel, reviewKey, sortByUrgency,
} from './reviewModerationModel.js';
import {
  DeadlineChip, DecisionLine, EditedMarker, ModerationLog, PublicReplyComposer, PublicReplyView,
  AnalysisSlot, QueueFilter, RemoveReplyDialog, ReviewStars, ReviewText, SourceLabel, StatusBadge,
} from './ReviewModerationParts.jsx';
import { useModerationActions, useNow } from './useModerationActions.js';
import styles from './ReviewModerationVariantA.module.css';

export default function ReviewModerationVariantA({ reviews, api, ui, english, notify, onUpdated, onEmailReply, showSlots }) {
  const now = useNow();
  const actions = useModerationActions({ api, english, notify, onUpdated });
  const [hideTarget, setHideTarget] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [filter, setFilter] = useState('all');
  const ordered = useMemo(() => sortByUrgency(reviews, now), [reviews, now]);
  const counts = useMemo(() => queueCounts(ordered, now), [ordered, now]);
  const shown = useMemo(() => ordered.filter((review) => matchesQueueFilter(review, filter, now)), [ordered, filter, now]);

  return (
    <>
      <div className={styles.toolbar}>
        <QueueFilter value={filter} onChange={setFilter} counts={counts} english={english} />
        <AnalysisSlot kind="filter" show={showSlots} english={english} />
      </div>
      {shown.length === 0 ? (
        <p className={styles.empty}>{english ? 'Nothing waiting in this view.' : 'لا شيء ينتظر في هذا العرض.'}</p>
      ) : null}
      <div className={styles.grid}>
        {shown.map((review) => (
          <ReviewCard
            key={reviewKey(review)}
            review={review}
            now={now}
            english={english}
            ui={ui}
            api={api}
            actions={actions}
            onHide={setHideTarget}
            onRemoveReply={setRemoveTarget}
            onEmailReply={onEmailReply}
            showSlots={showSlots}
          />
        ))}
      </div>

      {hideTarget ? (
        <HideDialog
          review={hideTarget}
          english={english}
          ui={ui}
          saving={actions.isBusy(hideTarget, 'hide')}
          serverError={actions.errorFor(hideTarget)}
          onClose={() => setHideTarget(null)}
          onConfirm={async (reason) => {
            if (await actions.hide(hideTarget, reason)) setHideTarget(null);
          }}
        />
      ) : null}

      {removeTarget ? (
        <RemoveReplyDialog
          english={english}
          ui={ui}
          saving={actions.isBusy(removeTarget, 'removeReply')}
          serverError={actions.errorFor(removeTarget)}
          onClose={() => setRemoveTarget(null)}
          onConfirm={async () => {
            if (await actions.removeReply(removeTarget)) setRemoveTarget(null);
          }}
        />
      ) : null}
    </>
  );
}

function ReviewCard({ review, now, english, ui, api, actions, onHide, onRemoveReply, onEmailReply, showSlots }) {
  const { Button } = ui;
  const copy = moderationCopy(english);
  const [composing, setComposing] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const key = reviewKey(review);
  const busy = Boolean(actions.busy);
  const error = actions.errorFor(review);
  const logId = `rm-a-log-${key}`;

  return (
    <article className={styles.card} aria-label={`${review.customer}: ${review.product ?? copy.storeExperience}`}>
      <header className={styles.head}>
        <div className={styles.who}>
          <span className={styles.customer}>{review.customer}</span>
          <SourceLabel review={review} english={english} />
        </div>
        <div className={styles.badges}>
          <StatusBadge review={review} english={english} ui={ui} />
          <AnalysisSlot kind="badge" show={showSlots} english={english} />
        </div>
      </header>

      <div className={styles.meta}>
        <ReviewStars rating={review.rating} english={english} />
        <DeadlineChip review={review} english={english} now={now} showAutoIn />
        <EditedMarker review={review} english={english} />
      </div>

      <ReviewText text={review.text} english={english} />
      <DecisionLine review={review} english={english} />

      {composing ? (
        <PublicReplyComposer
          review={review}
          english={english}
          ui={ui}
          saving={actions.isBusy(review, 'reply')}
          serverError={error}
          onCancel={() => setComposing(false)}
          onSubmit={async (text) => {
            if (await actions.saveReply(review, text)) setComposing(false);
          }}
        />
      ) : review.public_reply ? (
        <div className={styles.replyBlock}>
          <PublicReplyView reply={review.public_reply} english={english} />
          <div className={styles.replyTools}>
            <Button variant="ghost" size="sm" icon={PencilLine} disabled={busy} onClick={() => setComposing(true)}>{copy.publicReplyEdit}</Button>
            <Button variant="ghost" size="sm" icon={Trash2} disabled={busy} onClick={() => onRemoveReply(review)}>{copy.publicReplyRemove}</Button>
          </div>
        </div>
      ) : null}

      {error && !composing ? <p className={styles.error} role="alert">{error}</p> : null}

      <footer className={styles.foot}>
        <div className={styles.decide}>
          {review.status !== 'published' ? (
            <Button variant="success" size="sm" icon={Check} loading={actions.isBusy(review, 'publish')} disabled={busy} onClick={() => actions.publish(review)}>{copy.publish}</Button>
          ) : null}
          {review.status !== 'rejected' ? (
            <Button variant="outline" size="sm" icon={EyeOff} disabled={busy} onClick={() => onHide(review)}>{copy.hide}</Button>
          ) : null}
        </div>
        <div className={styles.secondary}>
          <button
            type="button"
            className={styles.textBtn}
            aria-expanded={logOpen}
            aria-controls={logId}
            onClick={() => setLogOpen((open) => !open)}
          >
            <History size={14} aria-hidden="true" />
            {copy.log}
          </button>
          {!review.public_reply && !composing && canReplyPublicly(review) ? (
            <button type="button" className={styles.textBtn} disabled={busy} onClick={() => setComposing(true)}>
              <MessageSquareReply size={14} aria-hidden="true" />
              {copy.publicReply}
            </button>
          ) : null}
          {review.email ? (
            <button type="button" className={styles.textBtn} disabled={busy} onClick={() => onEmailReply?.(review)}>
              <Mail size={14} aria-hidden="true" />
              {copy.emailReply}
            </button>
          ) : null}
        </div>
      </footer>

      {logOpen ? (
        <section id={logId} className={styles.logPanel} aria-label={copy.log}>
          <ModerationLog review={review} api={api} english={english} ui={ui} dense />
        </section>
      ) : null}
    </article>
  );
}

/** The existing modal, with the reason as a required radio list. */
function HideDialog({ review, english, ui, saving, serverError, onClose, onConfirm }) {
  const { Modal, Button } = ui;
  const copy = moderationCopy(english);
  const [reason, setReason] = useState(null);
  const [missing, setMissing] = useState(false);

  function confirm() {
    if (!reason) {
      setMissing(true);
      return;
    }
    onConfirm(reason);
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title={copy.hideTitle}
      size="md"
      variant="review-moderation"
      closeLabel={english ? 'Close' : 'إغلاق'}
      closeOnBackdrop={!saving}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{copy.cancel}</Button>
          <Button variant="danger" icon={EyeOff} loading={saving} onClick={confirm}>{copy.hideConfirm}</Button>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <div className={styles.quote}>
          <div className={styles.quoteHead}>
            <strong>{review.customer}</strong>
            <ReviewStars rating={review.rating} english={english} size={13} />
          </div>
          <p dir="auto">{review.text}</p>
        </div>

        <fieldset className={styles.reasons} aria-invalid={missing && !reason}>
          <legend>{copy.hideReasonLegend}</legend>
          {HIDE_REASONS.map((value) => (
            <label key={value} className={styles.reason} data-checked={reason === value ? 'true' : undefined}>
              <input
                type="radio"
                name={`hide-reason-${reviewKey(review)}`}
                value={value}
                checked={reason === value}
                onChange={() => { setReason(value); setMissing(false); }}
                disabled={saving}
              />
              <span className={styles.reasonText}>
                <strong>{reasonLabel(value, english)}</strong>
                <span>{reasonHint(value, english)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {missing && !reason ? <p className={styles.error} role="alert">{copy.hideReasonRequired}</p> : null}
        {serverError ? <p className={styles.error} role="alert">{serverError}</p> : null}
        <p className={styles.note}>{copy.hideKeepsText}</p>
      </div>
    </Modal>
  );
}
