// Variant C, «مسارات المهلة ونافذة مراجعة»: the list is grouped by where each review
// stands against the 72-hour window (overdue, awaiting, auto-published, decided).
// Each row opens one review dialog in the existing modal style, with three tabs:
// the decision (reason from a list), the public reply, and the log.
//
// Room for #238 (review analysis): its sentiment filter joins the toolbar after the
// lane links; its sentiment badge joins the badge cluster of each row and of the
// dialog summary; its analysis details can become a fourth dialog tab.

import { useMemo, useState } from 'react';
import { AlarmClock, CheckCheck, ChevronDown, Clock3, Eye, EyeOff, Mail, MessageSquareReply, PencilLine, Trash2, Zap } from 'lucide-react';
import {
  AUTO_PUBLISH_DAYS, DECISION_WINDOW_HOURS, HIDE_REASONS, canReplyPublicly, localDigits, moderationCopy, moderationLane,
  reasonHint, reasonLabel, reviewKey, sortByUrgency,
} from './reviewModerationModel.js';
import {
  DeadlineChip, DecisionLine, EditedMarker, ModerationLog, PublicReplyComposer, PublicReplyView,
  AnalysisSlot, RemoveReplyDialog, ReviewStars, ReviewText, SourceLabel, StatusBadge,
} from './ReviewModerationParts.jsx';
import { useModerationActions, useNow } from './useModerationActions.js';
import styles from './ReviewModerationVariantC.module.css';

const LANES = ['overdue', 'open', 'auto', 'decided'];
const LANE_COPY = {
  overdue: {
    icon: AlarmClock,
    ar: ['متأخرة', `تجاوزت ${localDigits(DECISION_WINDOW_HOURS, false)} ساعة دون قرار. تُنشر تلقائياً بعد ${localDigits(AUTO_PUBLISH_DAYS, false)} أيام من وصولها.`],
    en: ['Overdue', `Past ${DECISION_WINDOW_HOURS} hours without a decision. They publish themselves ${AUTO_PUBLISH_DAYS} days after arriving.`],
  },
  open: {
    icon: Clock3,
    ar: ['بانتظار القرار', `أمامك ${localDigits(DECISION_WINDOW_HOURS, false)} ساعة من وصول التقييم أو تعديله.`],
    en: ['Awaiting decision', `You have ${DECISION_WINDOW_HOURS} hours from when a review arrives or is edited.`],
  },
  auto: {
    icon: Zap,
    ar: ['نُشرت تلقائياً', 'مرت المهلة دون قرار فنُشرت. أخفِ ما يخالف القواعد بسبب.'],
    en: ['Auto-published', 'No decision in time, so they went live. Hide any that break the rules, with a reason.'],
  },
  decided: {
    icon: CheckCheck,
    ar: ['تم البتّ', 'منشورة أو مخفية بقرار من الفريق.'],
    en: ['Decided', 'Published or hidden by the team.'],
  },
};

const TABS = ['decision', 'reply', 'log'];
const TAB_COPY = { decision: ['القرار', 'Decision'], reply: ['الرد العلني', 'Public reply'], log: ['السجل', 'Log'] };

export default function ReviewModerationVariantC({ reviews, api, ui, english, notify, onUpdated, onEmailReply, showSlots }) {
  const copy = moderationCopy(english);
  const now = useNow();
  const actions = useModerationActions({ api, english, notify, onUpdated });
  const [openKey, setOpenKey] = useState(null);
  const [collapsed, setCollapsed] = useState({ decided: true });

  const lanes = useMemo(() => {
    const grouped = { overdue: [], open: [], auto: [], decided: [] };
    for (const review of sortByUrgency(reviews, now)) grouped[moderationLane(review, now)].push(review);
    return grouped;
  }, [reviews, now]);

  const open = reviews.find((review) => reviewKey(review) === openKey) ?? null;

  return (
    <div className={styles.board}>
      <nav className={styles.toolbar} aria-label={english ? 'Lanes' : 'المسارات'}>
        {LANES.map((lane) => {
          const Icon = LANE_COPY[lane].icon;
          return (
            <a key={lane} className={styles.jump} href={`#rm-lane-${lane}`} data-lane={lane} data-empty={lanes[lane].length === 0 ? 'true' : undefined}>
              <Icon size={14} aria-hidden="true" />
              {LANE_COPY[lane][english ? 'en' : 'ar'][0]}
              <span className={styles.jumpCount}>{localDigits(lanes[lane].length, english)}</span>
            </a>
          );
        })}
        <AnalysisSlot kind="filter" show={showSlots} english={english} />
      </nav>

      {LANES.map((lane) => {
        const items = lanes[lane];
        if (items.length === 0) return null;
        const Icon = LANE_COPY[lane].icon;
        const [title, explainer] = LANE_COPY[lane][english ? 'en' : 'ar'];
        const isCollapsed = Boolean(collapsed[lane]);
        const listId = `rm-lane-list-${lane}`;
        return (
          <section key={lane} id={`rm-lane-${lane}`} className={styles.lane} data-lane={lane} aria-labelledby={`rm-lane-title-${lane}`}>
            <header className={styles.laneHead}>
              <span className={styles.laneIcon}><Icon size={18} aria-hidden="true" /></span>
              <div className={styles.laneText}>
                <h2 id={`rm-lane-title-${lane}`} className={styles.laneTitle}>
                  {title}
                  <span className={styles.laneCount}>{localDigits(items.length, english)}</span>
                </h2>
                <p className={styles.laneExplainer}>{explainer}</p>
              </div>
              <button
                type="button"
                className={styles.collapse}
                aria-expanded={!isCollapsed}
                aria-controls={listId}
                onClick={() => setCollapsed((prev) => ({ ...prev, [lane]: !prev[lane] }))}
              >
                <ChevronDown size={18} aria-hidden="true" />
                <span className={styles.srOnly}>{isCollapsed ? (english ? 'Show' : 'إظهار') : (english ? 'Collapse' : 'طي')}</span>
              </button>
            </header>

            {isCollapsed ? null : (
              <ul id={listId} className={styles.rows}>
                {items.map((review) => (
                  <li key={reviewKey(review)} className={styles.row}>
                    <div className={styles.who}>
                      <span className={styles.name}>{review.customer}</span>
                      <SourceLabel review={review} english={english} />
                      <ReviewStars rating={review.rating} english={english} size={13} />
                    </div>
                    <div className={styles.body}>
                      <p className={styles.excerpt} dir="auto">{review.text}</p>
                      {review.public_reply ? (
                        <p className={styles.replyLine}>
                          <MessageSquareReply size={13} aria-hidden="true" />
                          <span className={styles.replyLabel}>{copy.publicReplyTitle}:</span>
                          <span className={styles.replyText} dir="auto">{review.public_reply.text}</span>
                        </p>
                      ) : null}
                      <EditedMarker review={review} english={english} />
                    </div>
                    <div className={styles.state}>
                      {lane === 'decided' ? <StatusBadge review={review} english={english} ui={ui} /> : <DeadlineChip review={review} english={english} now={now} />}
                      <AnalysisSlot kind="badge" show={showSlots} english={english} />
                    </div>
                    <button type="button" className={styles.open} onClick={() => setOpenKey(reviewKey(review))}>
                      {english ? 'Review' : 'مراجعة'}
                      <span className={styles.srOnly}> {review.customer}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {open ? (
        <ReviewDialog
          key={openKey}
          review={open}
          now={now}
          english={english}
          ui={ui}
          api={api}
          actions={actions}
          onClose={() => setOpenKey(null)}
          onEmailReply={(review) => { setOpenKey(null); onEmailReply?.(review); }}
          showSlots={showSlots}
        />
      ) : null}
    </div>
  );
}

function ReviewDialog({ review, now, english, ui, api, actions, onClose, onEmailReply, showSlots }) {
  const { Modal, Button, SelectField } = ui;
  const copy = moderationCopy(english);
  const firstTab = review.status === 'pending' ? 'decision' : review.public_reply ? 'reply' : 'decision';
  const [tab, setTab] = useState(firstTab);
  const [choice, setChoice] = useState(review.status === 'rejected' ? 'hide' : review.status === 'published' ? 'publish' : null);
  const [reason, setReason] = useState(review.status === 'rejected' ? review.moderation?.reason ?? '' : '');
  const [problem, setProblem] = useState('');
  const [composing, setComposing] = useState(!review.public_reply && canReplyPublicly(review));
  const [removing, setRemoving] = useState(false);
  const busy = Boolean(actions.busy);
  const saving = actions.isBusy(review, 'publish') || actions.isBusy(review, 'hide');
  const error = actions.errorFor(review);
  const unchanged = (choice === 'publish' && review.status === 'published')
    || (choice === 'hide' && review.status === 'rejected' && reason === review.moderation?.reason);

  async function saveDecision() {
    if (!choice) {
      setProblem(english ? 'Choose publish or hide' : 'اختر النشر أو الإخفاء');
      return;
    }
    if (choice === 'hide' && !reason) {
      setProblem(copy.hideReasonRequired);
      return;
    }
    const ok = choice === 'publish' ? await actions.publish(review) : await actions.hide(review, reason);
    if (ok) onClose();
  }

  function onTabKey(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
    const next = TABS[(TABS.indexOf(tab) + (forward ? 1 : -1) + TABS.length) % TABS.length];
    setTab(next);
    event.currentTarget.querySelector(`#rm-c-tab-${next}`)?.focus();
  }

  const footer = tab === 'decision' ? (
    <>
      <Button variant="ghost" onClick={onClose} disabled={saving}>{copy.cancel}</Button>
      <Button variant={choice === 'hide' ? 'danger' : 'primary'} icon={choice === 'hide' ? EyeOff : Eye} loading={saving} disabled={unchanged || (busy && !saving)} onClick={saveDecision}>
        {choice === 'hide' ? copy.hideConfirm : english ? 'Publish review' : 'نشر التقييم'}
      </Button>
    </>
  ) : (
    <Button variant="ghost" onClick={onClose}>{english ? 'Close' : 'إغلاق'}</Button>
  );

  return (
    <>
      <Modal
        isOpen={!removing}
        onClose={saving ? () => {} : onClose}
        title={english ? `Review by ${review.customer}` : `مراجعة تقييم ${review.customer}`}
        size="lg"
        variant="review-moderation"
        closeLabel={english ? 'Close' : 'إغلاق'}
        closeOnBackdrop={!saving}
        footer={footer}
      >
        <div className={styles.dialog}>
          <div className={styles.summary}>
            <div className={styles.summaryHead}>
              <div className={styles.summaryWho}>
                <SourceLabel review={review} english={english} />
                <ReviewStars rating={review.rating} english={english} size={15} />
              </div>
              <div className={styles.summaryBadges}>
                <StatusBadge review={review} english={english} ui={ui} />
                <DeadlineChip review={review} english={english} now={now} showAutoIn />
                <AnalysisSlot kind="badge" show={showSlots} english={english} />
              </div>
            </div>
            <EditedMarker review={review} english={english} />
            <ReviewText text={review.text} english={english} clamp={6} />
          </div>

          <div className={styles.tabs} role="tablist" aria-label={english ? 'Review sections' : 'أقسام المراجعة'} onKeyDown={onTabKey}>
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`rm-c-tab-${key}`}
                aria-selected={tab === key}
                aria-controls={`rm-c-panel-${key}`}
                tabIndex={tab === key ? 0 : -1}
                className={styles.tab}
                onClick={() => setTab(key)}
              >
                {TAB_COPY[key][english ? 1 : 0]}
              </button>
            ))}
          </div>

          <div id={`rm-c-panel-${tab}`} role="tabpanel" aria-labelledby={`rm-c-tab-${tab}`} className={styles.panel}>
            {tab === 'decision' ? (
              <div className={styles.decision}>
                <DecisionLine review={review} english={english} />
                <div className={styles.options} role="radiogroup" aria-label={english ? 'Decision' : 'القرار'}>
                  {[
                    { value: 'publish', icon: Eye, label: copy.publish, hint: english ? 'Visible on the store whatever its stars.' : 'يظهر في المتجر مهما كانت نجومه.' },
                    { value: 'hide', icon: EyeOff, label: copy.hide, hint: english ? 'Only for a rule break, with its reason.' : 'فقط لمخالفة القواعد، مع سببها.' },
                  ].map((option) => (
                    <label key={option.value} className={styles.option} data-checked={choice === option.value ? 'true' : undefined} data-kind={option.value}>
                      <input
                        type="radio"
                        name={`rm-c-choice-${reviewKey(review)}`}
                        value={option.value}
                        checked={choice === option.value}
                        onChange={() => { setChoice(option.value); setProblem(''); }}
                        disabled={saving}
                      />
                      <option.icon size={18} aria-hidden="true" />
                      <span className={styles.optionText}>
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {choice === 'hide' ? (
                  <div className={styles.reasonField}>
                    <SelectField
                      label={copy.hideReasonLegend}
                      options={HIDE_REASONS.map((value) => ({ value, label: reasonLabel(value, english) }))}
                      value={reason}
                      onChange={(event) => { setReason(event.target.value); setProblem(''); }}
                      placeholder={english ? 'Choose a reason' : 'اختر السبب'}
                      required
                      disabled={saving}
                      error={problem && !reason ? problem : undefined}
                    />
                    <p className={styles.hint}>{reason ? reasonHint(reason, english) : copy.hideKeepsText}</p>
                  </div>
                ) : null}
                {problem && choice !== 'hide' ? <p className={styles.error} role="alert">{problem}</p> : null}
                {error ? <p className={styles.error} role="alert">{error}</p> : null}
              </div>
            ) : null}

            {tab === 'reply' ? (
              <div className={styles.replyTab}>
                {composing ? (
                  <PublicReplyComposer
                    review={review}
                    english={english}
                    ui={ui}
                    label={review.public_reply ? copy.publicReplyEdit : copy.publicReplyAdd}
                    saving={actions.isBusy(review, 'reply')}
                    serverError={error}
                    onCancel={review.public_reply ? () => setComposing(false) : undefined}
                    onSubmit={async (text) => {
                      if (await actions.saveReply(review, text)) setComposing(false);
                    }}
                  />
                ) : review.public_reply ? (
                  <div className={styles.preview}>
                    <p className={styles.previewLabel}>{copy.previewAsCustomer}</p>
                    <div className={styles.previewReview}>
                      <ReviewStars rating={review.rating} english={english} size={13} />
                      <ReviewText text={review.text} english={english} clamp={2} />
                      <PublicReplyView reply={review.public_reply} english={english} clamp={8} />
                    </div>
                    <div className={styles.replyActions}>
                      <Button variant="ghost" size="sm" icon={PencilLine} disabled={busy} onClick={() => setComposing(true)}>{copy.publicReplyEdit}</Button>
                      <Button variant="ghost" size="sm" icon={Trash2} disabled={busy} onClick={() => setRemoving(true)}>{copy.publicReplyRemove}</Button>
                    </div>
                  </div>
                ) : (
                  <p className={styles.hint}>{copy.publicReplyHiddenHint}</p>
                )}
                {error && !composing ? <p className={styles.error} role="alert">{error}</p> : null}
                {review.email ? (
                  <div className={styles.emailRow}>
                    <p className={styles.hint}>{english ? 'Need to talk to the customer privately?' : 'تحتاج إلى مراسلة العميل بشكل خاص؟'}</p>
                    <Button variant="outline" size="sm" icon={Mail} disabled={busy} onClick={() => onEmailReply(review)}>{copy.emailReply}</Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'log' ? <ModerationLog review={review} api={api} english={english} ui={ui} /> : null}
          </div>
        </div>
      </Modal>

      {removing ? (
        <RemoveReplyDialog
          english={english}
          ui={ui}
          saving={actions.isBusy(review, 'removeReply')}
          serverError={error}
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            if (await actions.removeReply(review)) {
              setRemoving(false);
              setComposing(canReplyPublicly(review));
            }
          }}
        />
      ) : null}
    </>
  );
}
