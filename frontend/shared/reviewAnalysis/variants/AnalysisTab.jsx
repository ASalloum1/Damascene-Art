// Layout C «تبويب تحليل مستقل» (#238): moderation and analysis are two tabs of the page.
// The moderation tab is the #96 board unchanged. The analysis tab is its own workspace:
// a facet list (kind, then follow-up, each emotion the server lists, neutral and
// pending) beside a list ordered by what most needs follow-up. «فتح في الإشراف» opens
// the review in the moderation tab.
//
// Filter rule: the analysis tab has no status filter; its counts cover every review of
// the chosen kind, and the list shows exactly those.

import { useId, useMemo, useState } from 'react';
import { ChevronDown, Flag, Gavel, HeartPulse, Package, SquareArrowOutUpRight, Store } from 'lucide-react';
import ReviewModerationBoard from '../../reviewModeration/ReviewModerationBoard.jsx';
import { customerName, localDigits, reviewKey, timeAgo } from '../../reviewModeration/reviewModerationModel.js';
import { ReviewStars, SourceLabel, StatusBadge } from '../../reviewModeration/ReviewModerationParts.jsx';
import { emotionLook, NEUTRAL } from '../emotionMap.js';
import {
  analysisCopy, catalogKeys, emotionCounts, FOLLOW_UP, matchesEmotionFilter, PENDING, REVIEW_SOURCES,
} from '../reviewAnalysisModel.js';
import {
  AnalysisDetails, AnalysisServiceNotice, AnalysisSignal, AnalysisStateChip, FollowUpMark,
} from '../ReviewAnalysisParts.jsx';
import { useReviewAnalysis } from '../useReviewAnalysis.js';
import partStyles from '../ReviewAnalysis.module.css';
import styles from './AnalysisTab.module.css';

const SOURCE_ICON = { product: Package, customer: Store };

/** Follow-up first (strongest follow-up emotion first), then any result, then the rest; newest last breaks ties. */
function triageOrder(views, followUpKeys) {
  const strength = (view) => (view.followUp
    ? 2 + Math.max(...view.emotions.filter((e) => followUpKeys.has(e.key)).map((e) => e.probability))
    : view.state === 'analysed' ? 1 : 0);
  return (a, b) => strength(views(b)) - strength(views(a)) || new Date(b.submitted_at ?? b.date) - new Date(a.submitted_at ?? a.date);
}

export default function AnalysisTab({ status, reviews, catalog, english, ui, board }) {
  const { renderSummary, ...boardProps } = board;
  const { Tabs } = ui;
  const copy = analysisCopy(english);
  const analysis = useReviewAnalysis(reviews, catalog);
  const { viewOf, unavailable } = analysis;
  const [tab, setTab] = useState('moderation');
  const [focus, setFocus] = useState(null);

  const followUpCount = useMemo(
    () => (unavailable ? 0 : reviews.filter((review) => viewOf(review).followUp).length),
    [reviews, viewOf, unavailable],
  );

  function openInModeration(review) {
    setFocus(reviewKey(review));
    setTab('moderation');
  }

  const tabs = [
    { id: 'moderation', label: <span className={styles.tabLabel}><Gavel size={15} aria-hidden="true" />{english ? 'Moderation' : 'الإشراف'}</span> },
    {
      id: 'analysis',
      label: (
        <span className={styles.tabLabel}>
          <HeartPulse size={15} aria-hidden="true" />
          {copy.title}
          {followUpCount > 0 ? (
            <span className={styles.tabFlag} title={copy.followUp}>
              <Flag size={11} strokeWidth={2.6} aria-hidden="true" />
              {localDigits(followUpCount, english)}
              <span className={partStyles.srOnly}>{copy.followUp}</span>
            </span>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <div className={styles.layout}>
      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} variant="underline" />
      {tab === 'moderation' ? (
        <div id="tabpanel-moderation" role="tabpanel">
          <ReviewModerationBoard
            key={focus ?? 'queue'}
            {...boardProps}
            status={status}
            reviews={reviews}
            ui={ui}
            english={english}
            summary={renderSummary(reviews)}
            initialSelectedKey={focus ?? undefined}
          />
        </div>
      ) : (
        <div id="tabpanel-analysis" role="tabpanel" className={styles.panel}>
          <AnalysisWorkspace status={status} reviews={reviews} catalog={catalog} english={english} ui={ui} analysis={analysis} onOpen={openInModeration} />
        </div>
      )}
    </div>
  );
}

function AnalysisWorkspace({ status, reviews, catalog, english, ui, analysis, onOpen }) {
  const copy = analysisCopy(english);
  const { viewOf, followUp, unavailable } = analysis;
  const [source, setSource] = useState('product');
  const [emotion, setEmotion] = useState(FOLLOW_UP);

  const ofSource = useMemo(() => reviews.filter((review) => review.source === source), [reviews, source]);
  const sourceCounts = useMemo(
    () => Object.fromEntries(REVIEW_SOURCES.map((key) => [key, reviews.filter((review) => review.source === key).length])),
    [reviews],
  );
  const counts = useMemo(() => emotionCounts(ofSource.map(viewOf), catalog), [ofSource, viewOf, catalog]);
  // Follow-up is the default view; when nothing needs it, show everything instead of an empty list.
  const activeEmotion = emotion === FOLLOW_UP && counts[FOLLOW_UP] === 0 ? '' : emotion;
  const list = useMemo(
    () => (unavailable ? ofSource : ofSource.filter((review) => matchesEmotionFilter(viewOf(review), activeEmotion)))
      .toSorted(triageOrder(viewOf, followUp)),
    [ofSource, activeEmotion, viewOf, followUp, unavailable],
  );

  if (status === 'loading') {
    return (
      <div className={styles.skeleton} role="status" aria-label={copy.loading}>
        <span /><span /><span />
      </div>
    );
  }
  if (status !== 'ready') {
    const { EmptyState } = ui;
    return <EmptyState icon={HeartPulse} title={copy.empty} />;
  }

  const keys = catalogKeys(catalog);
  const facetKeys = [FOLLOW_UP, ...keys.filter((key) => followUp.has(key)), ...keys.filter((key) => !followUp.has(key)), NEUTRAL, PENDING];
  const facetLabel = (key) => (key === FOLLOW_UP ? copy.followUp : key === PENDING ? copy.pending : emotionLook(key, english).label);

  return (
    <>
      {unavailable ? <AnalysisServiceNotice english={english} /> : null}
      <div className={styles.workspace}>
        <aside className={styles.facets} aria-label={english ? 'Filters' : 'التصفية'}>
          <div className={`${styles.facetGroup} ${styles.kinds}`} role="group" aria-label={english ? 'Kind of review' : 'نوع التقييم'}>
            {REVIEW_SOURCES.map((key) => {
              const Icon = SOURCE_ICON[key];
              return (
                <button key={key} type="button" className={styles.kind} aria-pressed={source === key} onClick={() => setSource(key)}>
                  <Icon size={15} aria-hidden="true" />
                  <span>{copy.source[key]}</span>
                  <span className={styles.facetCount}>{localDigits(sourceCounts[key], english)}</span>
                </button>
              );
            })}
          </div>

          {unavailable ? null : (
            <div className={styles.facetGroup} role="group" aria-label={copy.filterLabel}>
              <button type="button" className={styles.facet} aria-pressed={activeEmotion === ''} onClick={() => setEmotion('')}>
                <span className={styles.facetLabel}>{copy.allEmotions}</span>
                <span className={styles.facetCount}>{localDigits(counts.total, english)}</span>
              </button>
              {facetKeys.map((key) => {
                const look = key === FOLLOW_UP || key === PENDING ? null : emotionLook(key, english);
                const Icon = key === FOLLOW_UP ? Flag : look?.icon;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`${styles.facet} ${partStyles.tone}`}
                    data-tone={key === FOLLOW_UP ? 'danger' : look?.tone ?? 'neutral'}
                    data-kind={key === FOLLOW_UP ? 'follow-up' : key === PENDING ? 'pending' : undefined}
                    data-empty={counts[key] === 0 ? 'true' : undefined}
                    aria-pressed={activeEmotion === key}
                    onClick={() => setEmotion(key)}
                  >
                    <span className={styles.facetLabel}>
                      {Icon ? <Icon size={14} strokeWidth={2.2} aria-hidden="true" /> : null}
                      <span dir="auto">{facetLabel(key)}</span>
                    </span>
                    <span className={styles.facetCount}>{localDigits(counts[key], english)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className={styles.results} aria-labelledby="ra-c-results">
          <h2 id="ra-c-results" className={styles.resultsTitle}>
            {copy.source[source]}
            {activeEmotion && !unavailable ? <span className={styles.resultsScope}> · {facetLabel(activeEmotion)}</span> : null}
            <span className={styles.resultsCount}>{localDigits(list.length, english)}</span>
          </h2>
          {list.length === 0 ? <p className={styles.noMatch}>{copy.noMatch}</p> : (
            <ol className={styles.list}>
              {list.map((review) => (
                <ResultItem key={reviewKey(review)} review={review} view={viewOf(review)} english={english} ui={ui} followUpKeys={followUp} onOpen={onOpen} />
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

function ResultItem({ review, view, english, ui, followUpKeys, onOpen }) {
  const copy = analysisCopy(english);
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  return (
    <li className={styles.item} data-follow-up={view.followUp ? 'true' : undefined}>
      <div className={styles.itemHead}>
        <span className={styles.itemWho}>
          <strong>{customerName(review, english)}</strong>
          <SourceLabel review={review} english={english} />
        </span>
        <span className={styles.itemStatus}>
          <ReviewStars rating={review.rating} english={english} size={12} />
          <StatusBadge review={review} english={english} ui={ui} />
        </span>
      </div>
      {review.text ? <p className={styles.itemText} dir="auto">{review.text}</p> : null}
      <div className={styles.itemSignals}>
        {view.followUp ? <FollowUpMark english={english} /> : null}
        {view.state === 'unavailable' ? <AnalysisStateChip state="unavailable" english={english} /> : (
          <AnalysisSignal view={view} english={english} followUpKeys={followUpKeys} max={4} withPercent />
        )}
      </div>
      <div className={styles.itemFoot}>
        <span className={styles.itemTime}>{timeAgo(review.submitted_at ?? review.date, english)}</span>
        <span className={styles.itemActions}>
          {view.state === 'analysed' ? (
            <button type="button" className={styles.linkButton} aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((value) => !value)}>
              <ChevronDown size={14} aria-hidden="true" data-open={open ? 'true' : undefined} />
              {english ? 'Analysis details' : 'تفاصيل التحليل'}
            </button>
          ) : null}
          <button type="button" className={styles.openButton} onClick={() => onOpen(review)}>
            <SquareArrowOutUpRight size={14} aria-hidden="true" />
            {english ? 'Open in moderation' : 'فتح في الإشراف'}
          </button>
        </span>
      </div>
      {open ? (
        <div id={detailsId} className={styles.itemDetails}>
          <AnalysisDetails view={view} english={english} followUpKeys={followUpKeys} />
        </div>
      ) : null}
    </li>
  );
}
