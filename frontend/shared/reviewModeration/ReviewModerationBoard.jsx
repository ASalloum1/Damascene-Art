// Review moderation board (#96, owner-approved variant B «قائمة ولوحة مراجعة»): a compact
// queue ordered by deadline beside one review panel. The decision, the reason chips, the
// public reply, the private contact and the log all live in the panel, with no dialog.
// On a phone the panel opens over the queue. One toolbar above the split holds the
// status filter and the host page's search and filters.
//
// Emotion analysis (#238) joins through the optional `analysis` slots below: a line on
// each queue row, a badge in the panel head and a card between the review text and the
// decision. Without them the board renders exactly as #96 approved it.

import TruncatedValue from '../TruncatedValue.jsx';
import { useContext, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, EyeOff, Gavel, Lock, Mail, MessageCircle, MessagesSquare, MessageSquareReply, PencilLine, Trash2, X,
} from 'lucide-react';
import {
  HIDE_REASONS, STATUS_QUEUE_FILTERS, canMessageCustomer, canReplyPublicly, customerName, matchesQueueFilter, moderationCopy,
  moderationLane, queueCounts, reasonHint, reasonLabel, reviewKey, reviewSubject, sortByUrgency, timeAgo,
} from './reviewModerationModel.js';
import {
  ConversationComposer, DeadlineChip, DecisionLine, EditedMarker, ModerationLog, PublicReplyComposer, PublicReplyView,
  ListState, QueueFilter, RemoveReplyDialog, ReviewStars, ReviewText, SourceLabel, StatusBadge,
} from './ReviewModerationParts.jsx';
import { ReviewRulesContext } from './reviewRulesContext.js';
import { useModerationActions, useNow } from './useModerationActions.js';
import { handleRadioKeys } from '../radioGroupKeys.js';
import { hasDraft } from '../staff-orders/useDraftNavigation.js';
import { UnsavedChangesContext } from '../unsavedChanges.js';
import partStyles from './ReviewModeration.module.css';
import styles from './ReviewModerationBoard.module.css';

/**
 * `status` is the host's list state: 'loading', 'error', 'empty' (no reviews at all) or
 * 'ready', with the failed load's `loadError`. A search or filter that matches nothing keeps the toolbar and says so in the queue.
 * `api` holds updateStatus, savePublicReply, removePublicReply, startConversation and events.
 * `rules` is the review list response's `rules` (the text limits and the auto-publish days).
 *
 * Optional, for #238's review analysis (all default to nothing):
 * - `analysis.row(review)`, `analysis.badges(review)` and `analysis.details(review)` render
 *   into the queue row, the panel head's badge cluster and the panel before the decision.
 * - `queueFilter` and `onQueueFilterChange` let the host own the status filter.
 */
export default function ReviewModerationBoard({ status, loadError, onRetry, ui, english, rules, ...props }) {
  return (
    <div className={partStyles.board} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      {status === 'ready' ? (
        <ReviewRulesContext.Provider value={rules}>
          <ReviewQueue ui={ui} english={english} {...props} />
        </ReviewRulesContext.Provider>
      ) : <ListState status={status} error={loadError} english={english} ui={ui} onRetry={onRetry} />}
    </div>
  );
}

function ReviewQueue({
  reviews, api, ui, english, notify, onUpdated, onEmailReply, onOpenConversation, filters, summary,
  analysis, queueFilter, onQueueFilterChange,
}) {
  const copy = moderationCopy(english);
  const now = useNow();
  const actions = useModerationActions({ api, english, notify, onUpdated });
  const [ownFilter, setOwnFilter] = useState('decide');
  const filter = queueFilter ?? ownFilter;
  const setFilter = onQueueFilterChange ?? setOwnFilter;
  // Select the most urgent review once, so a decision never jumps the panel to another review.
  const [selectedKey, setSelectedKey] = useState(() => {
    const first = sortByUrgency(reviews).find((review) => matchesQueueFilter(review, filter));
    return first ? reviewKey(first) : null;
  });
  const [panelOpen, setPanelOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const guard = useContext(UnsavedChangesContext);

  const ordered = useMemo(() => sortByUrgency(reviews, now), [reviews, now]);
  const counts = useMemo(() => queueCounts(ordered, now), [ordered, now]);
  const queue = useMemo(() => ordered.filter((review) => matchesQueueFilter(review, filter, now)), [ordered, filter, now]);

  // The selection follows the review even when a decision moves it out of the filter.
  const selected = ordered.find((review) => reviewKey(review) === selectedKey) ?? queue[0] ?? null;
  const selectedId = selected ? reviewKey(selected) : null;

  async function select(review) {
    // Opening another review closes this one's reply form, with what was typed in it.
    if (reviewKey(review) !== selectedId && hasDraft() && !await guard.confirmDiscard()) return;
    setSelectedKey(reviewKey(review));
    setPanelOpen(true);
  }

  return (
    <div className={styles.layout}>
      <div className={styles.top}>
        {summary}
        <div className={styles.toolbar} role="search" aria-label={english ? 'Find reviews' : 'البحث في التقييمات'}>
          <QueueFilter value={filter} onChange={setFilter} counts={counts} english={english} keys={STATUS_QUEUE_FILTERS} />
          {filters ? <div className={styles.hostFilters}>{filters}</div> : null}
        </div>
      </div>

      <div className={styles.split}>
        <section className={styles.queue} aria-label={english ? 'Review queue' : 'قائمة المراجعة'}>
          {queue.length === 0 ? (
            <p className={styles.queueEmpty}>{english ? 'No reviews match this view.' : 'لا تقييمات تطابق هذا العرض.'}</p>
          ) : (
            <ul className={styles.rows}>
              {queue.map((review) => {
                const key = reviewKey(review);
                const lane = moderationLane(review, now);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className={styles.row}
                      aria-current={selectedId === key ? 'true' : undefined}
                      onClick={() => select(review)}
                    >
                      <span className={styles.rowTop}>
                        <span className={styles.rowName}>{review.customer ? <bdi>{review.customer}</bdi> : customerName(review, english)}</span>
                        <ReviewStars rating={review.rating} english={english} size={12} />
                      </span>
                      <span className={styles.rowSource}><SourceLabel review={review} english={english} /></span>
                      <span className={styles.rowText}><TruncatedValue>{review.text}</TruncatedValue></span>
                      {analysis?.row ? analysis.row(review) : null}
                      <span className={styles.rowChips}>
                        <DeadlineChip review={review} english={english} now={now} />
                        {lane === 'decided' ? <StatusBadge review={review} english={english} ui={ui} /> : null}
                        {review.public_reply ? (
                          <span className={styles.replied} title={copy.publicReplyTitle}>
                            <MessageSquareReply size={13} aria-hidden="true" />
                            <span className={styles.srOnly}>{copy.publicReplyTitle}</span>
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selected ? (
          <ReviewPanel
            key={selectedId}
            review={selected}
            now={now}
            english={english}
            ui={ui}
            api={api}
            actions={actions}
            open={panelOpen}
            onClose={() => setPanelOpen(false)}
            onEmailReply={onEmailReply}
            onOpenConversation={onOpenConversation}
            onRemoveReply={setRemoveTarget}
            analysis={analysis}
          />
        ) : null}

        {removeTarget ? (
          <RemoveReplyDialog
            english={english}
            ui={ui}
            saving={actions.isBusy(removeTarget, 'removeReply')}
            serverError={actions.errorFor(removeTarget, 'removeReply')}
            onClose={() => setRemoveTarget(null)}
            onConfirm={async () => {
              if (await actions.removeReply(removeTarget)) setRemoveTarget(null);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function ReviewPanel({ review, now, english, ui, api, actions, open, onClose, onEmailReply, onOpenConversation, onRemoveReply, analysis }) {
  const { Button } = ui;
  const copy = moderationCopy(english);
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState(null);
  const [missing, setMissing] = useState(false);
  const reasons = useRef(null);
  const replyCard = useRef(null);
  const guard = useContext(UnsavedChangesContext);
  const [composing, setComposing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const busy = Boolean(actions.busy);
  const hideBusy = actions.isBusy(review, 'hide');
  const decisionError = actions.errorFor(review, 'decision');
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const ids = {
    decision: `rm-b-decision-${review.id}`, reply: `rm-b-reply-${review.id}`, contact: `rm-b-contact-${review.id}`, log: `rm-b-log-${review.id}`,
  };

  function cancelHide() {
    setHiding(false);
    setReason(null);
    setMissing(false);
  }

  async function confirmHide() {
    if (!reason) {
      setMissing(true);
      reasons.current.querySelector('[role=radio]').focus();
      return;
    }
    // A hidden review takes no public reply (ADR 0031), so the one being written goes with it.
    if (hasDraft(replyCard.current) && !await guard.confirmDiscard()) return;
    if (await actions.hide(review, reason)) {
      cancelHide();
      setComposing(false);
    }
  }

  return (
    <article className={styles.panel} data-open={open ? 'true' : undefined} aria-label={`${customerName(review, english)}: ${reviewSubject(review, english)}`}>
      <button type="button" className={styles.back} onClick={onClose}>
        <BackIcon size={16} aria-hidden="true" />
        {english ? 'Back to the queue' : 'العودة إلى القائمة'}
      </button>

      <header className={styles.panelHead}>
        <div className={styles.panelWho}>
          <h2 className={styles.panelName}>{review.customer ? <bdi>{review.customer}</bdi> : customerName(review, english)}</h2>
          <SourceLabel review={review} english={english} />
        </div>
        <div className={styles.badges}>
          <StatusBadge review={review} english={english} ui={ui} />
          {analysis?.badges ? analysis.badges(review) : null}
        </div>
      </header>

      <div className={styles.panelMeta}>
        <ReviewStars rating={review.rating} english={english} size={16} />
        <DeadlineChip review={review} english={english} now={now} showAutoIn />
        <EditedMarker review={review} english={english} />
      </div>

      <ReviewText text={review.text} english={english} clamp={12} />
      {analysis?.details ? analysis.details(review) : null}

      <div className={styles.actions}>
        <section className={styles.card} data-wide={hiding ? 'true' : undefined} aria-labelledby={ids.decision}>
          <header className={styles.cardHead}>
            <span className={styles.cardIcon} aria-hidden="true"><Gavel size={15} /></span>
            <h3 id={ids.decision} className={styles.cardTitle}>{english ? 'Decision' : 'القرار'}</h3>
          </header>
          {review.status === 'pending' ? <p className={styles.cardHint}>{copy.decisionPending}</p> : <DecisionLine review={review} english={english} />}

          {hiding ? (
            <div className={styles.hideForm}>
              <p className={styles.legend} id={`${ids.decision}-reason`}>{copy.hideReasonLegend}</p>
              <div
                ref={reasons}
                className={styles.chips}
                role="radiogroup"
                aria-labelledby={`${ids.decision}-reason`}
                aria-describedby={`${ids.decision}-hint`}
                aria-invalid={missing && !reason}
                onKeyDown={handleRadioKeys}
              >
                {HIDE_REASONS.map((value, index) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={reason === value}
                    tabIndex={(reason ? reason === value : index === 0) ? 0 : -1}
                    className={styles.chip}
                    disabled={hideBusy}
                    onClick={() => { setReason(value); setMissing(false); }}
                  >
                    {reason === value ? <Check size={13} aria-hidden="true" /> : null}
                    {reasonLabel(value, english)}
                  </button>
                ))}
              </div>
              <p id={`${ids.decision}-hint`} className={styles.reasonHint} data-missing={missing && !reason ? 'true' : undefined} aria-live="polite">
                {reason ? reasonHint(reason, english) : missing ? copy.hideReasonRequired : copy.hideKeepsText}
              </p>
              <div className={styles.inlineActions}>
                <Button variant="ghost" size="sm" icon={X} onClick={cancelHide} disabled={hideBusy}>{copy.cancel}</Button>
                <Button variant="danger" size="sm" icon={EyeOff} loading={hideBusy} disabled={busy && !hideBusy} onClick={confirmHide}>{copy.hideConfirm}</Button>
              </div>
            </div>
          ) : (
            <div className={styles.cardActions}>
              {review.status !== 'published' ? (
                <Button variant="success" size="sm" icon={Check} loading={actions.isBusy(review, 'publish')} disabled={busy} onClick={() => actions.publish(review)}>{copy.publish}</Button>
              ) : null}
              {review.status !== 'rejected' ? (
                <Button variant="outline" size="sm" icon={EyeOff} disabled={busy} onClick={() => setHiding(true)}>{copy.hide}</Button>
              ) : null}
            </div>
          )}
          {decisionError ? <p className={styles.error} role="alert">{decisionError}</p> : null}
        </section>

        <section ref={replyCard} className={styles.card} data-wide={composing ? 'true' : undefined} aria-labelledby={ids.reply}>
          <header className={styles.cardHead}>
            <span className={styles.cardIcon} aria-hidden="true"><MessageSquareReply size={15} /></span>
            <h3 id={ids.reply} className={styles.cardTitle}>{copy.publicReply}</h3>
          </header>
          {composing && canReplyPublicly(review) ? (
            <PublicReplyComposer
              review={review}
              english={english}
              ui={ui}
              label={review.public_reply ? copy.publicReplyEdit : copy.publicReplyAdd}
              saving={actions.isBusy(review, 'reply')}
              serverError={actions.errorFor(review, 'reply')}
              onCancel={() => setComposing(false)}
              onSubmit={async (text) => {
                if (await actions.saveReply(review, text)) setComposing(false);
              }}
            />
          ) : review.public_reply ? (
            <>
              <PublicReplyView reply={review.public_reply} english={english} clamp={3} />
              {canReplyPublicly(review) ? null : <p className={styles.cardHint}>{copy.publicReplyHiddenHint}</p>}
              <div className={styles.cardActions}>
                {canReplyPublicly(review) ? (
                  <Button variant="ghost" size="sm" icon={PencilLine} disabled={busy} onClick={() => setComposing(true)}>{copy.publicReplyEdit}</Button>
                ) : null}
                <Button variant="ghost" size="sm" icon={Trash2} disabled={busy} onClick={() => onRemoveReply(review)}>{copy.publicReplyRemove}</Button>
              </div>
            </>
          ) : canReplyPublicly(review) ? (
            <>
              <p className={styles.cardHint}>{copy.publicReplyCardHint}</p>
              <div className={styles.cardActions}>
                <Button variant="outline" size="sm" icon={MessageSquareReply} disabled={busy} onClick={() => setComposing(true)}>{copy.publicReplyAdd}</Button>
              </div>
            </>
          ) : (
            <p className={styles.cardHint}>{copy.publicReplyHiddenNone}</p>
          )}
        </section>

        <section className={styles.card} data-wide={messaging ? 'true' : undefined} aria-labelledby={ids.contact}>
          <header className={styles.cardHead}>
            <span className={styles.cardIcon} aria-hidden="true"><Lock size={15} /></span>
            <h3 id={ids.contact} className={styles.cardTitle}>{copy.privateContact}</h3>
          </header>
          {messaging ? (
            <ConversationComposer
              review={review}
              english={english}
              ui={ui}
              saving={actions.isBusy(review, 'conversation')}
              serverError={actions.errorFor(review, 'conversation')}
              onCancel={() => setMessaging(false)}
              onSubmit={async (message) => {
                if (await actions.startConversation(review, message)) setMessaging(false);
              }}
            />
          ) : (
            <>
              {review.support_conversation ? (
                <p className={styles.thread}>
                  <MessagesSquare size={14} aria-hidden="true" />
                  <span>{copy.conversationOpen(timeAgo(review.support_conversation.last_message_at, english))}</span>
                </p>
              ) : (
                <p className={styles.cardHint}>{canMessageCustomer(review) ? copy.privateContactHint : copy.conversationNoAccount}</p>
              )}
              {canMessageCustomer(review) || review.email ? (
                <div className={styles.cardActions}>
                  {review.support_conversation ? (
                    <Button variant="outline" size="sm" icon={MessagesSquare} onClick={() => onOpenConversation?.(review)}>{copy.openConversation}</Button>
                  ) : canMessageCustomer(review) ? (
                    <Button variant="outline" size="sm" icon={MessageCircle} disabled={busy} onClick={() => setMessaging(true)}>{copy.messageCustomer}</Button>
                  ) : null}
                  {review.email ? (
                    <Button variant="outline" size="sm" icon={Mail} disabled={busy} onClick={() => onEmailReply?.(review)}>{copy.emailShort}</Button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      <section className={styles.block} aria-labelledby={ids.log}>
        <h3 id={ids.log} className={styles.blockTitle}>{copy.log}</h3>
        <ModerationLog review={review} api={api} english={english} />
      </section>
    </article>
  );
}
