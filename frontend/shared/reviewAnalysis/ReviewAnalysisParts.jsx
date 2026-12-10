// Parts of the review analysis (#238) shared by its layouts: the emotion badge, a review's
// signal in a queue row, the per-emotion probabilities, the analysis details for every
// state, and the service notice. Every emotion's look comes from emotionMap.js.

import { CircleSlash, CloudOff, Cpu, Flag, Hourglass } from 'lucide-react';
import { formatDateTime, localDigits, timeAgo } from '../reviewModeration/reviewModerationModel.js';
import { NEUTRAL, emotionLook } from './emotionMap.js';
import { analysisCopy, percent } from './reviewAnalysisModel.js';
import styles from './ReviewAnalysis.module.css';

/** One emotion: icon, label and, when given, its probability. */
export function EmotionBadge({ emotion, probability, english, followUp = false, size = 'sm' }) {
  const look = emotionLook(emotion, english);
  const Icon = look.icon;
  return (
    <span className={styles.emotion} data-tone={look.tone} data-size={size} data-follow-up={followUp ? 'true' : undefined} data-unknown={look.known ? undefined : 'true'}>
      <Icon size={size === 'md' ? 14 : 12} strokeWidth={2.2} aria-hidden="true" />
      <span dir="auto">{look.label}</span>
      {probability === undefined ? null : <span className={styles.emotionPct}>{percent(probability, english)}</span>}
    </span>
  );
}

/** «تحتاج متابعة»: a flag that does not rely on colour alone. */
export function FollowUpMark({ english, compact = false }) {
  const copy = analysisCopy(english);
  return (
    <span className={styles.followUp} title={copy.followUpHint}>
      <Flag size={12} strokeWidth={2.4} aria-hidden="true" />
      {compact ? <span className={styles.srOnly}>{copy.followUp}</span> : copy.followUp}
    </span>
  );
}

/** A quiet chip for a review with no result: awaiting analysis, or stars without text. */
export function AnalysisStateChip({ state, english }) {
  const copy = analysisCopy(english);
  if (state === 'pending') {
    return <span className={styles.stateChip} title={copy.pendingHint}><Hourglass size={12} aria-hidden="true" />{copy.pending}</span>;
  }
  if (state === 'no_text') {
    return <span className={styles.stateChip} title={copy.noTextHint}><CircleSlash size={12} aria-hidden="true" />{copy.noText}</span>;
  }
  if (state === 'unavailable') {
    return <span className={styles.stateChip} title={copy.unavailableHint}><CloudOff size={12} aria-hidden="true" />{copy.unavailable}</span>;
  }
  return null;
}

/**
 * A review's analysis at a glance: its strongest emotions (`max`, then «+n»), neutral,
 * or the state chip. `showUnavailable` is off where the page notice already says it.
 */
export function AnalysisSignal({ view, english, followUpKeys, max = 2, withPercent = false, showUnavailable = false }) {
  const copy = analysisCopy(english);
  if (view.state === 'unavailable' && !showUnavailable) return null;
  if (view.state !== 'analysed') return <AnalysisStateChip state={view.state} english={english} />;
  if (view.neutral) return <EmotionBadge emotion={NEUTRAL} english={english} />;
  const shown = view.emotions.slice(0, max);
  const rest = view.emotions.length - shown.length;
  return (
    <>
      {shown.map((emotion) => (
        <EmotionBadge
          key={emotion.key}
          emotion={emotion.key}
          probability={withPercent ? emotion.probability : undefined}
          followUp={followUpKeys.has(emotion.key)}
          english={english}
        />
      ))}
      {rest > 0 ? <span className={styles.more}>{localDigits(copy.more(rest), english)}</span> : null}
    </>
  );
}

/** Each detected emotion with its probability, strongest first. */
export function ProbabilityList({ view, english, followUpKeys }) {
  const copy = analysisCopy(english);
  return (
    <dl className={styles.probabilities} aria-label={copy.detected}>
      {view.emotions.map((emotion) => {
        const look = emotionLook(emotion.key, english);
        const Icon = look.icon;
        const followUp = followUpKeys.has(emotion.key);
        return (
          <div key={emotion.key} className={styles.probabilityRow} data-tone={look.tone}>
            <dt className={styles.probabilityLabel}>
              <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
              <span dir="auto">{look.label}</span>
              {followUp ? (
                <span className={styles.probabilityFlag} title={copy.followUp}>
                  <Flag size={11} strokeWidth={2.4} aria-hidden="true" />
                  <span className={styles.srOnly}>{copy.followUp}</span>
                </span>
              ) : null}
            </dt>
            <dd className={styles.probabilityBar} aria-hidden="true">
              <span style={{ inlineSize: `${Math.round(emotion.probability * 100)}%` }} />
            </dd>
            <dd className={styles.probabilityValue}>{percent(emotion.probability, english)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The model that produced the result, and when. */
export function AnalysisMeta({ view, english }) {
  const copy = analysisCopy(english);
  if (!view.model) return null;
  return (
    <p className={styles.meta}>
      <Cpu size={13} aria-hidden="true" />
      <span>{copy.model}: <bdi className={styles.metaCode}>{view.model.id}</bdi> · <bdi className={styles.metaCode}>{view.model.version}</bdi></span>
      {view.analysedAt ? (
        <span>
          · {copy.analysedAt}{' '}
          <time dateTime={view.analysedAt} title={formatDateTime(view.analysedAt, english)}>{timeAgo(view.analysedAt, english)}</time>
        </span>
      ) : null}
    </p>
  );
}

/** The details for whichever state the review's analysis is in. */
export function AnalysisDetails({ view, english, followUpKeys }) {
  const copy = analysisCopy(english);
  if (view.state === 'pending') return <p className={styles.hint}><Hourglass size={14} aria-hidden="true" />{copy.pendingHint}</p>;
  if (view.state === 'no_text') return <p className={styles.hint}><CircleSlash size={14} aria-hidden="true" />{copy.noTextHint}</p>;
  if (view.state === 'unavailable') return <p className={styles.hint}><CloudOff size={14} aria-hidden="true" />{copy.unavailableHint}</p>;
  return (
    <>
      {view.followUp ? <FollowUpMark english={english} /> : null}
      {view.neutral ? (
        <p className={styles.hint}><EmotionBadge emotion={NEUTRAL} english={english} />{copy.neutralHint}</p>
      ) : (
        <ProbabilityList view={view} english={english} followUpKeys={followUpKeys} />
      )}
      <AnalysisMeta view={view} english={english} />
    </>
  );
}

/** The page notice while the analysis service is down: the reviews stay usable. */
export function AnalysisServiceNotice({ english }) {
  const copy = analysisCopy(english);
  return (
    <div className={styles.notice} role="status">
      <CloudOff size={18} aria-hidden="true" />
      <p><strong>{copy.unavailable}.</strong> {copy.unavailableNotice}</p>
    </div>
  );
}
