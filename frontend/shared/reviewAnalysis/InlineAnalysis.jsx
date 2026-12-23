// Design A «داخل قائمة المراجعة», approved on #238 (d6b7cbe9) and finished in #122: the
// analysis lives inside the #96 board, where #96 left room for it. A strip above the
// board keeps product reviews and store ratings apart and holds the follow-up switch
// and the emotion filter; each queue row carries its emotions; the panel shows the
// analysis card before the decision.
//
// Filter rule (owner's rule 2 on #122): the review status and the emotion are
// independent. A status alone shows every review in it, analysed or not; a status and
// an emotion show only the reviews matching both. The emotion counts follow the queue's
// status filter, and the status counts follow the emotion filter, so each count is
// what a click shows. While the analysis service is down, stored results stay and the
// filter keeps working on them (owner's rule 3).

import { useMemo } from 'react';
import { ChevronDown, Flag, HeartPulse, Package, Store } from 'lucide-react';
import ReviewModerationBoard from '../reviewModeration/ReviewModerationBoard.jsx';
import { localDigits, matchesQueueFilter, STATUS_QUEUE_FILTERS } from '../reviewModeration/reviewModerationModel.js';
import look from '../tabLook.module.css';
import { emotionLook, NEUTRAL } from './emotionMap.js';
import {
  analysisCopy, emotionCounts, emotionFilterKeys, FOLLOW_UP, matchesEmotionFilter, PENDING, REVIEW_SOURCES,
} from './reviewAnalysisModel.js';
import {
  AnalysisDetails, AnalysisServiceNotice, AnalysisSignal, EmotionBadge, FollowUpMark,
} from './ReviewAnalysisParts.jsx';
import { useReviewAnalysis } from './useReviewAnalysis.js';
import boardStyles from '../reviewModeration/ReviewModerationBoard.module.css';
import styles from './InlineAnalysis.module.css';

const SOURCE_ICON = { product: Package, customer: Store };

/**
 * The review screen with emotion analysis. `reviews` are the page's reviews after its own
 * filters; `catalog` is the list response's `analysis`; `renderSummary(reviews)` draws the
 * page figures for the kind shown; the rest goes to ReviewModerationBoard.
 * `chosen` holds the address's `source`, `emotion` and `queue`, and `onChoose(changes)` writes them;
 * an unknown value reads as the default.
 */
export default function InlineAnalysis({ status, reviews, catalog, english, ui, chosen, onChoose, renderSummary, ...boardProps }) {
  const copy = analysisCopy(english);
  const analysis = useReviewAnalysis(reviews, catalog);
  const { viewOf } = analysis;
  const source = REVIEW_SOURCES.includes(chosen.source) ? chosen.source : 'product';
  const emotion = emotionFilterKeys(catalog).includes(chosen.emotion) ? chosen.emotion : '';
  const queueFilter = STATUS_QUEUE_FILTERS.includes(chosen.queue) ? chosen.queue : 'decide';
  const setEmotion = (value) => onChoose({ emotion: value || null });
  const ready = status === 'ready';

  const sourceCounts = useMemo(
    () => Object.fromEntries(REVIEW_SOURCES.map((key) => [key, reviews.filter((review) => review.source === key).length])),
    [reviews],
  );
  const ofSource = useMemo(() => reviews.filter((review) => review.source === source), [reviews, source]);
  const counts = useMemo(
    () => emotionCounts(ofSource.filter((review) => matchesQueueFilter(review, queueFilter)).map(viewOf), catalog),
    [ofSource, queueFilter, viewOf, catalog],
  );
  const shown = useMemo(
    () => (emotion ? ofSource.filter((review) => matchesEmotionFilter(viewOf(review), emotion)) : ofSource),
    [ofSource, emotion, viewOf],
  );

  const slots = {
    row: (review) => {
      const view = analysis.viewOf(review);
      return (
        <span className={styles.rowSignals}>
          {view.followUp ? <FollowUpMark english={english} compact /> : null}
          <AnalysisSignal view={view} english={english} followUpKeys={analysis.followUp} />
        </span>
      );
    },
    badges: (review) => {
      const view = analysis.viewOf(review);
      const top = view.state === 'analysed' ? view.emotions[0] : null;
      if (view.neutral) return <EmotionBadge emotion={NEUTRAL} english={english} />;
      return top ? <EmotionBadge emotion={top.key} followUp={analysis.followUp.has(top.key)} english={english} /> : null;
    },
    details: (review) => <AnalysisCard review={review} view={analysis.viewOf(review)} english={english} followUpKeys={analysis.followUp} />,
  };

  return (
    <div className={styles.layout}>
      <div className={styles.strip}>
        <div className={styles.sources} role="group" aria-label={english ? 'Kind of review' : 'نوع التقييم'}>
          {REVIEW_SOURCES.map((key) => {
            const Icon = SOURCE_ICON[key];
            return (
              <button key={key} type="button" className={`${styles.source} ${look.sectionTab}`} aria-pressed={source === key} onClick={() => onChoose({ source: key })}>
                <Icon size={15} aria-hidden="true" />
                {copy.source[key]}
                {ready ? <span className={`${styles.sourceCount} ${look.count}`}>{localDigits(sourceCounts[key])}</span> : null}
              </button>
            );
          })}
        </div>

        {ready ? (
          <div className={styles.emotionTools}>
            <button
              type="button"
              className={styles.followUpToggle}
              aria-pressed={emotion === FOLLOW_UP}
              onClick={() => setEmotion(emotion === FOLLOW_UP ? '' : FOLLOW_UP)}
            >
              <Flag size={14} strokeWidth={2.4} aria-hidden="true" />
              {copy.followUp}
              <span className={`${styles.toggleCount} centred-digits`}>{localDigits(counts[FOLLOW_UP])}</span>
            </button>
            <label className={styles.select}>
              <HeartPulse size={15} aria-hidden="true" className={styles.selectIcon} />
              <span className={styles.srOnly}>{copy.filterLabel}</span>
              <select value={emotion === FOLLOW_UP ? '' : emotion} onChange={(event) => setEmotion(event.target.value)}>
                <option value="">{copy.allEmotions}</option>
                {emotionFilterKeys(catalog).filter((key) => key !== FOLLOW_UP).map((key) => (
                  <option key={key} value={key}>
                    {key === PENDING ? copy.pending : emotionLook(key, english).label} ({localDigits(counts[key])})
                  </option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden="true" className={styles.selectChevron} />
            </label>
          </div>
        ) : null}
      </div>

      {ready && analysis.unavailable ? <AnalysisServiceNotice english={english} /> : null}

      <ReviewModerationBoard
        {...boardProps}
        status={status}
        reviews={shown}
        summary={renderSummary(ofSource)}
        ui={ui}
        english={english}
        analysis={slots}
        queueFilter={queueFilter}
        onQueueFilterChange={(queue) => onChoose({ queue })}
      />
    </div>
  );
}

/** The analysis card in the review panel, between the review text and the decision. */
function AnalysisCard({ review, view, english, followUpKeys }) {
  const copy = analysisCopy(english);
  const titleId = `ra-a-${review.source}-${review.id}`;
  return (
    <section className={boardStyles.card} aria-labelledby={titleId}>
      <header className={boardStyles.cardHead}>
        <span className={boardStyles.cardIcon} aria-hidden="true"><HeartPulse size={15} /></span>
        <h3 id={titleId} className={boardStyles.cardTitle}>{copy.title}</h3>
      </header>
      <AnalysisDetails view={view} english={english} followUpKeys={followUpKeys} />
    </section>
  );
}
