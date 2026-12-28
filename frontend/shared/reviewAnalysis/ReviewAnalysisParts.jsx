// Parts of the review analysis (#238's design A, #122): the emotion's icon and word, a review's signal in its row, the
// analysis in the panel for every state, and the service notice. Every emotion's look comes from emotionMap.js.

import { CloudOff, Flag, Hourglass } from 'lucide-react';
import { timeAgo } from '../reviewModeration/reviewModerationModel.js';
import Hint from '../ui/Hint.jsx';
import { NEUTRAL, emotionLook } from './emotionMap.js';
import { analysisCopy, percent } from './reviewAnalysisModel.js';
import styles from './ReviewAnalysis.module.css';

/** One emotion: its face and its word in its own colour. */
function Emotion({ emotion, english }) {
  const look = emotionLook(emotion, english);
  const Icon = look.icon;
  return (
    <span className={styles.emotion} data-tone={look.tone}>
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      <bdi>{look.label}</bdi>
    </span>
  );
}

/** «تحتاج متابعة»: a flag with its words, so it does not rely on the colour. */
function FollowUpMark({ english }) {
  const copy = analysisCopy(english);
  return <span className={styles.followUp} title={copy.followUpHint}><Flag size={14} strokeWidth={2} aria-hidden="true" />{copy.followUp}</span>;
}

/** A review's analysis at a glance: its strongest emotions (`max`, then «+n»), neutral, or that it is still to come. */
export function AnalysisSignal({ view, english, max = 2 }) {
  const copy = analysisCopy(english);
  // Stars without words: the row says so where the words would stand, and nothing is read from the stars.
  if (view.state === 'no_text') return <span aria-hidden="true">—</span>;
  if (view.state === 'pending') return <span className={styles.waits} title={copy.pendingHint}>{copy.pending}</span>;
  const shown = view.neutral ? [{ key: NEUTRAL }] : view.emotions.slice(0, max);
  const rest = view.emotions.length - shown.length;
  return (
    <span className={styles.signal}>
      {shown.map(({ key }) => <Emotion key={key} emotion={key} english={english} />)}
      {rest > 0 ? <bdi dir="ltr" className={styles.more}>{copy.more(rest)}</bdi> : null}
      {view.followUp ? <FollowUpMark english={english} /> : null}
    </span>
  );
}

/** Each detected emotion with its probability, strongest first. */
function ProbabilityList({ view, english }) {
  const copy = analysisCopy(english);
  return (
    <dl className={styles.list} aria-label={copy.detected}>
      {view.emotions.map((emotion) => {
        const look = emotionLook(emotion.key, english);
        const Icon = look.icon;
        return (
          <div key={emotion.key} className={styles.row} data-tone={look.tone}>
            <dt className={styles.label}>
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
              <bdi>{look.label}</bdi>
            </dt>
            <dd className={styles.bar} aria-hidden="true">
              <span style={{ inlineSize: `${Math.round(emotion.probability * 100)}%` }} />
            </dd>
            <dd className={styles.value}><bdi dir="ltr">{percent(emotion.probability)}</bdi></dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The analysis in the panel, for whichever state it is in. A review without words has none. */
export function AnalysisDetails({ view, english }) {
  const copy = analysisCopy(english);
  if (view.state === 'no_text') return null;
  return (
    <section className={styles.details} aria-label={copy.title}>
      <div className={styles.head}>
        <h3>{copy.title}</h3>
        {view.model ? (
          <Hint label={copy.about}>
            {copy.source}: <bdi dir="ltr">{view.model.id} · {view.model.version}</bdi>{view.analysedAt ? `${english ? ',' : '،'} ${timeAgo(view.analysedAt, english)}` : ''}
          </Hint>
        ) : null}
        {view.followUp ? <FollowUpMark english={english} /> : null}
      </div>
      {view.state === 'pending' ? <p className={styles.hint}><Hourglass size={16} strokeWidth={1.75} aria-hidden="true" />{copy.pendingHint}</p>
        : view.neutral ? <p className={styles.hint}><Emotion emotion={NEUTRAL} english={english} />{copy.neutralHint}</p>
          : <ProbabilityList view={view} english={english} />}
    </section>
  );
}

/** One line while the analysis service is down: the reviews stay usable. */
export function AnalysisServiceNotice({ english }) {
  const copy = analysisCopy(english);
  return (
    <p className={styles.notice} role="status">
      <CloudOff size={16} strokeWidth={1.75} aria-hidden="true" />
      <span><strong>{copy.unavailable}.</strong> {copy.unavailableNotice}</span>
    </p>
  );
}
