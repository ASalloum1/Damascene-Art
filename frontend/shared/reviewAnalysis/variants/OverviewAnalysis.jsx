// Layout B «لوحة المشاعر أولاً» (#238): an emotion overview above the #96 board is the way
// in. Product reviews and store ratings each get a column listing the server's emotions
// with how many reviews carry each; choosing one scopes the queue to that kind and
// emotion. Queue rows show the strongest emotion; the panel folds the details away.
//
// Filter rule: the overview counts every review whatever its status, so choosing an
// emotion also switches the queue to «الكل»; the status filter can narrow it again.

import { useMemo, useState } from 'react';
import { ChevronDown, Flag, Package, Store, X } from 'lucide-react';
import ReviewModerationBoard from '../../reviewModeration/ReviewModerationBoard.jsx';
import { localDigits } from '../../reviewModeration/reviewModerationModel.js';
import { emotionLook, NEUTRAL } from '../emotionMap.js';
import {
  analysisCopy, catalogKeys, emotionCounts, FOLLOW_UP, matchesEmotionFilter, PENDING, REVIEW_SOURCES,
} from '../reviewAnalysisModel.js';
import {
  AnalysisDetails, AnalysisServiceNotice, AnalysisSignal, AnalysisStateChip,
} from '../ReviewAnalysisParts.jsx';
import { useReviewAnalysis } from '../useReviewAnalysis.js';
import partStyles from '../ReviewAnalysis.module.css';
import styles from './OverviewAnalysis.module.css';

const SOURCE_ICON = { product: Package, customer: Store };
// Rows shown before «كل المشاعر» opens the rest (emotions no review carries wait there too).
const FIRST_ROWS = 6;

export default function OverviewAnalysis({ status, reviews, catalog, english, ui, board }) {
  const { renderSummary, filters, ...boardProps } = board;
  const copy = analysisCopy(english);
  const { viewOf, followUp, unavailable } = useReviewAnalysis(reviews, catalog);
  const [source, setSource] = useState('product');
  const [emotion, setEmotion] = useState('');
  const [queueFilter, setQueueFilter] = useState('decide');

  const bySource = useMemo(
    () => Object.fromEntries(REVIEW_SOURCES.map((key) => [key, reviews.filter((review) => review.source === key)])),
    [reviews],
  );
  const counts = useMemo(
    () => Object.fromEntries(REVIEW_SOURCES.map((key) => [key, emotionCounts(bySource[key].map(viewOf), catalog)])),
    [bySource, viewOf, catalog],
  );
  const shown = useMemo(
    () => (unavailable || !emotion ? bySource[source] : bySource[source].filter((review) => matchesEmotionFilter(viewOf(review), emotion))),
    [bySource, source, emotion, viewOf, unavailable],
  );

  function choose(nextSource, nextEmotion) {
    setSource(nextSource);
    setEmotion(nextEmotion);
    if (nextEmotion) setQueueFilter('all');
  }

  const SourceIcon = SOURCE_ICON[source];
  const activeLabel = emotion === FOLLOW_UP ? copy.followUp : emotion === PENDING ? copy.pending : emotion ? emotionLook(emotion, english).label : '';

  return (
    <div className={styles.layout}>
      {status === 'loading' ? <OverviewSkeleton english={english} /> : null}
      {status === 'ready' && unavailable ? <AnalysisServiceNotice english={english} /> : null}
      {status === 'ready' && !unavailable ? (
        <section className={styles.overview} aria-labelledby="ra-b-title">
          <h2 id="ra-b-title" className={styles.overviewTitle}>{copy.title}</h2>
          <div className={styles.columns}>
            {REVIEW_SOURCES.map((key) => (
              <SourceColumn
                key={key}
                source={key}
                counts={counts[key]}
                catalog={catalog}
                followUpKeys={followUp}
                english={english}
                active={source === key}
                activeEmotion={source === key ? emotion : ''}
                onChoose={choose}
              />
            ))}
          </div>
        </section>
      ) : null}

      <ReviewModerationBoard
        {...boardProps}
        status={status}
        reviews={shown}
        ui={ui}
        english={english}
        summary={renderSummary(bySource[source] ?? [])}
        queueFilter={queueFilter}
        onQueueFilterChange={setQueueFilter}
        filters={(
          <>
            {filters}
            <span className={styles.scope}>
              <SourceIcon size={14} aria-hidden="true" />
              {copy.source[source]}
              {activeLabel ? (
                <button type="button" className={styles.scopeClear} onClick={() => setEmotion('')} aria-label={`${copy.clear}: ${activeLabel}`}>
                  {activeLabel}
                  <X size={13} aria-hidden="true" />
                </button>
              ) : null}
            </span>
          </>
        )}
        analysis={{
          row: (review) => {
            const view = viewOf(review);
            if (view.state === 'unavailable') return null;
            return (
              <span className={styles.rowSignal}>
                <AnalysisSignal view={view} english={english} followUpKeys={followUp} max={1} withPercent />
              </span>
            );
          },
          details: (review) => <AnalysisDisclosure view={viewOf(review)} english={english} followUpKeys={followUp} />,
        }}
      />
    </div>
  );
}

/** One kind of review: follow-up first, then each emotion the server lists, then neutral and pending. */
function SourceColumn({ source, counts, catalog, followUpKeys, english, active, activeEmotion, onChoose }) {
  const copy = analysisCopy(english);
  const [expanded, setExpanded] = useState(false);
  const Icon = SOURCE_ICON[source];
  const keys = catalogKeys(catalog);
  // Follow-up emotions first, each group in the server's order; then neutral.
  const ordered = [...keys.filter((key) => followUpKeys.has(key)), ...keys.filter((key) => !followUpKeys.has(key)), NEUTRAL];
  const withReviews = ordered.filter((key) => counts[key] > 0);
  const rows = expanded ? ordered : withReviews.slice(0, FIRST_ROWS);
  const hidden = ordered.length - rows.length;
  const titleId = `ra-b-${source}`;
  const pressed = (key) => active && activeEmotion === key;

  return (
    <section className={styles.column} data-active={active ? 'true' : undefined} aria-labelledby={titleId}>
      <header className={styles.columnHead}>
        <button type="button" className={styles.columnTitle} aria-pressed={active && !activeEmotion} onClick={() => onChoose(source, '')}>
          <Icon size={16} aria-hidden="true" />
          <span id={titleId}>{copy.source[source]}</span>
        </button>
        <span className={styles.columnMeta}>{localDigits(copy.analysedOf(counts.analysed, counts.total), english)}</span>
      </header>

      {counts.total === 0 ? <p className={styles.columnEmpty}>{copy.empty}</p> : (
        <>
          <button type="button" className={styles.followUpRow} aria-pressed={pressed(FOLLOW_UP)} onClick={() => onChoose(source, FOLLOW_UP)} disabled={counts[FOLLOW_UP] === 0}>
            <Flag size={16} strokeWidth={2.4} aria-hidden="true" />
            <span className={styles.followUpLabel}>{copy.followUp}</span>
            <span className={styles.followUpCount}>{localDigits(counts[FOLLOW_UP], english)}</span>
          </button>

          {counts.analysed > 0 ? (
            <ul className={styles.rows}>
              {rows.map((key) => {
                const look = emotionLook(key, english);
                const RowIcon = look.icon;
                const share = counts.analysed > 0 ? counts[key] / counts.analysed : 0;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className={`${styles.row} ${partStyles.tone}`}
                      data-tone={look.tone}
                      data-empty={counts[key] === 0 ? 'true' : undefined}
                      aria-pressed={pressed(key)}
                      onClick={() => onChoose(source, key)}
                      disabled={counts[key] === 0}
                    >
                      <span className={styles.rowLabel}>
                        <RowIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                        <span dir="auto">{look.label}</span>
                        {followUpKeys.has(key) ? <Flag size={11} strokeWidth={2.4} className={styles.rowFlag} aria-hidden="true" /> : null}
                      </span>
                      <span className={styles.rowBar} aria-hidden="true"><span style={{ inlineSize: `${Math.round(share * 100)}%` }} /></span>
                      <span className={styles.rowCount}>{localDigits(counts[key], english)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {hidden > 0 || expanded ? (
            <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
              <ChevronDown size={14} aria-hidden="true" data-open={expanded ? 'true' : undefined} />
              {expanded ? copy.showFewer : `${copy.showAll} (${localDigits(ordered.length, english)})`}
            </button>
          ) : null}

          {counts[PENDING] > 0 ? (
            <button type="button" className={styles.pendingRow} aria-pressed={pressed(PENDING)} onClick={() => onChoose(source, PENDING)}>
              <AnalysisStateChip state="pending" english={english} />
              <span className={styles.rowCount}>{localDigits(counts[PENDING], english)}</span>
            </button>
          ) : null}
          {counts.analysed === 0 && counts[PENDING] > 0 ? <p className={styles.columnEmpty}>{copy.pendingHint}</p> : null}
        </>
      )}
    </section>
  );
}

/** The panel's analysis: one line with the emotions, the details folded under it. */
function AnalysisDisclosure({ view, english, followUpKeys }) {
  const copy = analysisCopy(english);
  if (view.state === 'unavailable') return null;
  return (
    <details className={styles.disclosure}>
      <summary className={styles.disclosureSummary}>
        <span className={styles.disclosureTitle}>{copy.title}</span>
        <span className={styles.disclosureSignal}>
          <AnalysisSignal view={view} english={english} followUpKeys={followUpKeys} max={3} withPercent />
        </span>
        <ChevronDown size={16} aria-hidden="true" className={styles.disclosureChevron} />
      </summary>
      <div className={styles.disclosureBody}>
        <AnalysisDetails view={view} english={english} followUpKeys={followUpKeys} />
      </div>
    </details>
  );
}

function OverviewSkeleton({ english }) {
  const copy = analysisCopy(english);
  return (
    <div className={styles.columns} role="status" aria-label={copy.loading}>
      {REVIEW_SOURCES.map((key) => (
        <div key={key} className={`${styles.column} ${styles.skeleton}`} aria-hidden="true">
          <span /><span /><span /><span />
        </div>
      ))}
    </div>
  );
}
