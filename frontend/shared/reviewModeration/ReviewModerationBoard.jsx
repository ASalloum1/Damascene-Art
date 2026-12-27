// The reviews of both staff apps (#96, #404): one row each, led by what the customer wrote, with «نشر» and «إخفاء» on the
// row of a review that needs a decision. A row opens its review beside the list, with the analysis, the public reply,
// the private contact and the log.

import { useContext, useMemo, useRef, useState } from 'react';
import { Check, Mail, MessageCircle, MessageSquareReply, MessagesSquare, PencilLine, Star, Trash2 } from 'lucide-react';
import { focusWasLost } from '../focusWasLost.js';
import { pressedRow } from '../pressedRow.mjs';
import { hasDraft } from '../staff-orders/useDraftNavigation.js';
import { dateTimeText } from '../staffDateTime.mjs';
import Button from '../ui/Button.jsx';
import { Pages } from '../ui/DataTable.jsx';
import EmptyList from '../ui/EmptyList.jsx';
import Modal from '../ui/Modal.jsx';
import RecordNav from '../ui/RecordNav.jsx';
import table from '../ui/table.module.css';
import { UnsavedChangesContext } from '../unsavedChanges.js';
import useNeighbours from '../useNeighbours.js';
import {
  canMessageCustomer, canReplyPublicly, customerName, matchesQueueFilter, moderationCopy, reviewKey, reviewSubject, sortByUrgency, timeAgo,
} from './reviewModerationModel.js';
import {
  ConversationComposer, EditedMarker, HideMenu, ModerationLog, PublicReplyComposer, PublicReplyView, RemoveReplyDialog, ReviewStars, ReviewState,
} from './ReviewModerationParts.jsx';
import { useModerationActions } from './useModerationActions.js';
import styles from './ReviewModerationBoard.module.css';

const PAGE_SIZE = 25;
const nameOf = (review, english) => (review.customer ? <bdi>{review.customer}</bdi> : customerName(review, english));

/**
 * Mount it anew (`key`) for every change of the filters.
 *
 * @param {Array<object>} reviews — the kind shown, after every filter but the state's
 * @param {Array<object>} all — every review, for one that was opened from a link
 * @param {string} filter — one of STATUS_QUEUE_FILTERS
 * @param {boolean} searched — whether a filter besides the state is on; `onClear` takes them away
 * @param {string} [openKey] — the review open beside the list; `onOpen(key | null)`
 * @param {boolean} suspended — a window of the page stands over the review
 * @param {object} api — updateStatus, savePublicReply, removePublicReply, startConversation and events
 * @param {{ row: function, details: function }} analysis — what the emotion analysis says, in a row and in the panel
 */
export default function ReviewModerationBoard({
  reviews, all, filter, now, english, api, notify, analysis, searched, onClear, onShowAll, openKey, onOpen, suspended, onUpdated, onEmailReply, onOpenConversation,
}) {
  const copy = moderationCopy(english);
  const actions = useModerationActions({ api, english, notify, onUpdated });
  const [{ page, pageSize }, setPages] = useState({ page: 1, pageSize: PAGE_SIZE });
  const [removing, setRemoving] = useState(null);
  // A review decided here keeps its place until the list is opened again: the next one must not slide under a second
  // press, and a wrong decision is one press away from its answer.
  const [held, setHeld] = useState(() => new Map());

  const rows = useMemo(() => {
    const current = new Map(reviews.map((review) => [reviewKey(review), review]));
    const asListed = reviews.map((review) => held.get(reviewKey(review)) ?? review);
    return sortByUrgency(asListed.filter((review) => matchesQueueFilter(review, filter, now)), now)
      .map((review) => ({ id: reviewKey(review), review: current.get(reviewKey(review)) }));
  }, [reviews, held, filter, now]);

  async function decide(review, work) {
    const key = reviewKey(review);
    setHeld((before) => (before.has(key) ? before : new Map(before).set(key, review)));
    const done = await work();
    // The pressed button goes with the state it left.
    requestAnimationFrame(() => {
      if (!focusWasLost()) return;
      (document.querySelector('[data-testid="review-panel"] [data-staff-dialog-footer] button') ?? document.querySelector(`[data-review="${key}"]`))?.focus();
    });
    return done;
  }
  const publish = (review) => decide(review, () => actions.publish(review));
  const hide = (review, reason) => decide(review, () => actions.hide(review, reason));

  const opened = openKey ? all.find((review) => reviewKey(review) === openKey) : null;
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  const shown = rows.slice((Math.min(page, last) - 1) * pageSize, Math.min(page, last) * pageSize);

  return (
    <section className={styles.queue} aria-label={english ? 'Review queue' : 'قائمة المراجعة'}>
      {rows.length ? (
        <div className={table.card}>
          <div className={table.scroll}>
            <table className={`${table.table} ${table.sticky} ${table.opens} ${styles.list}`}>
              <thead>
                <tr>
                  <th scope="col">{english ? 'Review' : 'التقييم'}</th>
                  <th scope="col">{english ? 'Customer' : 'العميل'}</th>
                  <th scope="col">{english ? 'Emotion' : 'المشاعر'}</th>
                  <th scope="col">{english ? 'Status' : 'الحالة'}</th>
                  <th scope="col"><span className="visually-hidden">{english ? 'Action' : 'الإجراء'}</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ id, review }) => {
                  const asks = review.status === 'pending' || held.has(id);
                  const error = actions.errorFor(review, 'decision');
                  return (
                    <tr key={id} data-selected={openKey === id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(id); }}>
                      <th scope="row">
                        <span className={styles.top}>
                          <ReviewStars rating={review.rating} english={english} />
                          {/* The row says it opens; for a keyboard and a screen reader the text below is the button. */}
                          <span className={styles.opensIt} aria-hidden="true">{copy.openReview}</span>
                        </span>
                        <button type="button" className={`${table.open} ${styles.text}`} data-review={id} data-none={!review.text || undefined} aria-haspopup="dialog" onClick={() => onOpen(id)}>
                          {review.text ? <bdi>{review.text}</bdi> : copy.noText}
                        </button>
                        {review.public_reply || review.support_conversation ? (
                          <span className={styles.done}>
                            {review.public_reply ? <span><MessageSquareReply size={14} aria-hidden="true" />{copy.publicReplyTitle}</span> : null}
                            {review.support_conversation ? <span><MessagesSquare size={14} aria-hidden="true" />{copy.conversation}</span> : null}
                          </span>
                        ) : null}
                      </th>
                      <td>
                        {nameOf(review, english)}
                        {review.source === 'product' ? <small><bdi>{reviewSubject(review, english)}</bdi></small> : null}
                      </td>
                      <td>{analysis.row(review)}</td>
                      <td><ReviewState review={review} english={english} now={now} /></td>
                      <td className={table.edge}>
                        {asks ? (
                          <span className={table.actions}>
                            <Decide review={review} english={english} actions={actions} size="sm" onPublish={publish} onHide={hide} />
                          </span>
                        ) : null}
                        {error ? <small className={styles.error} role="alert">{error}</small> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pages page={Math.min(page, last)} pageSize={pageSize} total={rows.length} english={english}
            onPageChange={(next) => setPages({ page: next, pageSize })} onPageSizeChange={(size) => setPages({ page: 1, pageSize: size })} />
        </div>
      ) : (
        <EmptyList icon={Star} english={english} filtered={searched} noMatch={copy.noMatch} onClear={onClear}
          none={filter === 'decide' ? copy.noneWaiting : copy.noneHere}
          actionLabel={filter === 'all' ? undefined : copy.showAll} onAction={onShowAll} />
      )}

      {opened ? (
        <ReviewPanel
          review={opened} rows={rows} now={now} english={english} api={api} actions={actions} analysis={analysis} suspended={suspended || Boolean(removing)}
          onOpen={onOpen} onPublish={publish} onHide={hide} onRemoveReply={setRemoving} onEmailReply={onEmailReply} onOpenConversation={onOpenConversation}
        />
      ) : null}

      {removing ? (
        <RemoveReplyDialog
          english={english}
          saving={actions.isBusy(removing, 'removeReply')}
          serverError={actions.errorFor(removing, 'removeReply')}
          onClose={() => setRemoving(null)}
          onConfirm={async () => { if (await actions.removeReply(removing)) setRemoving(null); }}
        />
      ) : null}
    </section>
  );
}

/** «نشر» and «إخفاء», whichever the review does not have yet. */
function Decide({ review, english, actions, size, onPublish, onHide }) {
  const copy = moderationCopy(english);
  const busy = Boolean(actions.busy);
  return (
    <>
      {review.status === 'published' ? null : (
        <Button variant={size ? 'outline' : 'primary'} size={size} icon={Check} loading={actions.isBusy(review, 'publish')} disabled={busy}
          aria-label={copy.publishOf(customerName(review, english))} onClick={() => onPublish(review)}>{copy.publish}</Button>
      )}
      {review.status === 'rejected' ? null : (
        <HideMenu review={review} english={english} look={size ? 'ghost' : 'outline'} size={size} disabled={busy} onHide={(reason) => onHide(review, reason)} />
      )}
    </>
  );
}

function ReviewPanel({
  review, rows, now, english, api, actions, analysis, suspended, onOpen, onPublish, onHide, onRemoveReply, onEmailReply, onOpenConversation,
}) {
  const copy = moderationCopy(english);
  const key = reviewKey(review);
  const place = useNeighbours(rows, key);
  const guard = useContext(UnsavedChangesContext);
  const replyPart = useRef(null);
  // What is being written belongs to this review: the next one starts without it.
  const [writing, setWriting] = useState({ key });
  if (writing.key !== key) setWriting({ key });
  const write = (form, on = true) => setWriting((before) => ({ ...before, [form]: on }));
  const replying = Boolean(writing.reply) && canReplyPublicly(review);
  const messaging = Boolean(writing.message);
  const busy = Boolean(actions.busy);
  const error = actions.errorFor(review, 'decision');
  const conversation = review.support_conversation;

  // The focus goes back to what opened the panel, and after ‹ or › to the row's own text.
  const [opener] = useState(() => ({ key, by: document.activeElement }));
  const giveBack = () => (opener.key === key && opener.by !== document.body && opener.by?.isConnected
    ? opener.by
    : document.querySelector(`[data-review="${key}"]`) ?? true);

  async function hide(target, reason) {
    // A hidden review takes no public reply (ADR 0031), so the one being written goes with it.
    if (hasDraft(replyPart.current) && !await guard.confirmDiscard()) return;
    if (await onHide(target, reason)) write('reply', false);
  }

  return (
    <Modal
      isOpen variant="sheet" testId="review-panel" suspended={suspended} onClose={() => onOpen(null)} finalFocus={giveBack}
      lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
      title={nameOf(review, english)}
      subtitle={<><bdi>{reviewSubject(review, english)}</bdi> · {copy.written(dateTimeText(review.submitted_at ?? review.date, english))}</>}
      headerEnd={rows.length > 1 ? (
        <RecordNav place={place} total={rows.length} onSelect={(row) => onOpen(row.id)} previous={english ? 'Previous review' : 'التقييم السابق'} next={english ? 'Next review' : 'التقييم التالي'} />
      ) : null}
      footer={(
        <div className={styles.foot}>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <Decide review={review} english={english} actions={actions} onPublish={onPublish} onHide={hide} />
          <span className={styles.contact}>
            {canReplyPublicly(review) && !review.public_reply ? (
              <Button variant="ghost" icon={MessageSquareReply} disabled={busy || replying} onClick={() => write('reply')}>{copy.publicReply}</Button>
            ) : null}
            {conversation ? (
              <Button variant="ghost" icon={MessagesSquare} onClick={() => onOpenConversation(review)}>{copy.openConversation}</Button>
            ) : canMessageCustomer(review) ? (
              <Button variant="ghost" icon={MessageCircle} disabled={busy || messaging} onClick={() => write('message')}>{copy.messageCustomer}</Button>
            ) : null}
            {review.email ? <Button variant="ghost" icon={Mail} disabled={busy} onClick={() => onEmailReply(review)}>{copy.emailShort}</Button> : null}
          </span>
        </div>
      )}
    >
      <article key={key} className={styles.panel} aria-label={`${customerName(review, english)}: ${reviewSubject(review, english)}`}>
        <div className={styles.lead}>
          <ReviewStars rating={review.rating} english={english} size={18} />
          <ReviewState review={review} english={english} now={now} />
          <EditedMarker review={review} english={english} />
          <p dir={review.text ? 'auto' : undefined} data-none={!review.text || undefined}>{review.text || copy.noText}</p>
        </div>

        {replying || review.public_reply || !canReplyPublicly(review) ? (
          <section ref={replyPart} className={styles.part} aria-label={copy.publicReply}>
            {replying ? null : <h3>{copy.publicReplyTitle}</h3>}
            {replying ? (
              <PublicReplyComposer
                review={review}
                english={english}
                label={review.public_reply ? copy.publicReplyEdit : copy.publicReply}
                saving={actions.isBusy(review, 'reply')}
                serverError={actions.errorFor(review, 'reply')}
                onCancel={() => write('reply', false)}
                onSubmit={async (text) => { if (await actions.saveReply(review, text)) write('reply', false); }}
              />
            ) : review.public_reply ? (
              <>
                <PublicReplyView reply={review.public_reply} english={english} />
                {canReplyPublicly(review) ? null : <p className={styles.quiet}>{copy.publicReplyHiddenHint}</p>}
                <div className={styles.buttons}>
                  {canReplyPublicly(review) ? <Button variant="outline" size="sm" icon={PencilLine} disabled={busy} onClick={() => write('reply')}>{copy.publicReplyEdit}</Button> : null}
                  <Button variant="ghost" size="sm" icon={Trash2} disabled={busy} onClick={() => onRemoveReply(review)}>{copy.publicReplyRemove}</Button>
                </div>
              </>
            ) : <p className={styles.quiet}>{copy.publicReplyHiddenNone}</p>}
          </section>
        ) : null}

        {messaging || conversation || !canMessageCustomer(review) ? (
          <section className={styles.part} aria-label={copy.privateContact}>
            {messaging ? null : <h3>{copy.privateContact}</h3>}
            {messaging && !conversation ? (
              <ConversationComposer
                review={review}
                english={english}
                saving={actions.isBusy(review, 'conversation')}
                serverError={actions.errorFor(review, 'conversation')}
                onCancel={() => write('message', false)}
                onSubmit={async (message) => { if (await actions.startConversation(review, message)) write('message', false); }}
              />
            ) : (
              <p className={styles.quiet}>{conversation ? copy.conversationOpen(timeAgo(conversation.last_message_at, english)) : copy.conversationNoAccount}</p>
            )}
          </section>
        ) : null}

        {analysis.details(review)}

        <section className={styles.part} aria-label={copy.log}>
          <h3>{copy.log}</h3>
          <ModerationLog review={review} api={api} english={english} />
        </section>
      </article>
    </Modal>
  );
}
