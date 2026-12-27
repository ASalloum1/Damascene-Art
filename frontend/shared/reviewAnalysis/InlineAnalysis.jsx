// The reviews page of both staff apps: the two kinds of review in tabs, the filters over the list, and the emotion
// analysis inside each review (design A «داخل قائمة المراجعة» of #238, #122, #404).
//
// Filter rule (owner's rule 2 on #122): the review's state and its emotion are independent. A state alone shows every
// review in it, analysed or not; a state and an emotion show only the reviews matching both. The emotion counts follow
// the state's filter, and the state counts follow the emotion filter, so each count is what a press shows. While the
// analysis service is down, stored results stay and the filter keeps working on them (owner's rule 3).

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Flag } from 'lucide-react';
import { countWords } from '../countWords.mjs';
import ReviewEmailReplyModal from '../reviewModeration/ReviewEmailReplyModal.jsx';
import ReviewModerationBoard from '../reviewModeration/ReviewModerationBoard.jsx';
import { ListState, QueueFilter, ReviewFigures } from '../reviewModeration/ReviewModerationParts.jsx';
import {
  emailSubject, matchesQueueFilter, matchesReviewSearch, moderationCopy, queueCounts, reviewKey, reviewSummary, STATUS_QUEUE_FILTERS,
} from '../reviewModeration/reviewModerationModel.js';
import { ReviewRulesContext } from '../reviewModeration/reviewRulesContext.js';
import { useNow } from '../reviewModeration/useModerationActions.js';
import PageHead from '../staffShell/PageHead.jsx';
import look from '../tabLook.module.css';
import bar from '../ui/FilterBar.module.css';
import PageTabs, { TabActions } from '../ui/PageTabs.jsx';
import SearchInput from '../ui/SearchInput.jsx';
import SelectField from '../ui/SelectField.jsx';
import { emotionLook } from './emotionMap.js';
import {
  analysisCopy, emotionCounts, emotionFilterKeys, FOLLOW_UP, matchesEmotionFilter, PENDING, REVIEW_SOURCES,
} from './reviewAnalysisModel.js';
import { AnalysisDetails, AnalysisServiceNotice, AnalysisSignal } from './ReviewAnalysisParts.jsx';
import { useReviewAnalysis } from './useReviewAnalysis.js';
import styles from './InlineAnalysis.module.css';

const RATINGS = ['5', '4', '3', '2', '1'];

/**
 * @param {'loading'|'error'|'empty'|'ready'} status — `empty` means that there is no review at all
 * @param {object} catalog — the list response's `analysis`; `rules` its `rules` (the text limits and the days)
 * @param {object} chosen — the address's `source`, `queue`, `emotion`, `rating`, `q` and `review`; `onChoose(changes)` writes
 *   them, and an unknown value reads as the default
 * @param {function} sendEmail — `(review, { subject, message }) => Promise`
 * @param {boolean} [showDistribution] — the five kinds of stars, for the Admin only
 */
export default function InlineAnalysis({
  status, loadError, onRetry, reviews, catalog, rules, english, api, notify, chosen, onChoose, onUpdated, sendEmail, onOpenConversation, showDistribution = false,
}) {
  const copy = analysisCopy(english);
  const words = moderationCopy(english);
  const now = useNow();
  const analysis = useReviewAnalysis(reviews, catalog);
  const { viewOf } = analysis;
  const [emailTo, setEmailTo] = useState(null);
  const source = REVIEW_SOURCES.includes(chosen.source) ? chosen.source : 'product';
  const emotion = emotionFilterKeys(catalog).includes(chosen.emotion) ? chosen.emotion : '';
  const queueFilter = STATUS_QUEUE_FILTERS.includes(chosen.queue) ? chosen.queue : 'decide';
  const rating = RATINGS.includes(chosen.rating) ? chosen.rating : '';
  const search = chosen.q ?? '';
  const ready = status === 'ready';

  // A link can name a review that was written after the list loaded, or one that is gone: the list loads once more, and
  // when that does not bring it, the page says so instead of opening nothing.
  const missing = ready && chosen.review && !reviews.some((review) => reviewKey(review) === chosen.review) ? chosen.review : null;
  const looked = useRef({});
  const lookFor = useEffectEvent((key) => {
    if (looked.current.key !== key) {
      looked.current = { key, reviews };
      onRetry();
    } else if (looked.current.reviews !== reviews) {
      looked.current = {};
      notify({ type: 'error', message: words.reviewGone });
      onChoose({ review: null });
    }
  });
  useEffect(() => { if (missing) lookFor(missing); }, [missing, reviews]);

  const waiting = useMemo(() => Object.fromEntries(REVIEW_SOURCES.map((key) => [
    key, reviews.filter((review) => review.source === key && matchesQueueFilter(review, 'decide', now)).length,
  ])), [reviews, now]);
  const ofSource = useMemo(() => reviews.filter((review) => review.source === source), [reviews, source]);
  const found = useMemo(
    () => ofSource.filter((review) => matchesReviewSearch(review, search) && (!rating || String(review.rating) === rating)),
    [ofSource, search, rating],
  );
  const counts = useMemo(
    () => emotionCounts(found.filter((review) => matchesQueueFilter(review, queueFilter, now)).map(viewOf), catalog),
    [found, queueFilter, now, viewOf, catalog],
  );
  const shown = useMemo(
    () => (emotion ? found.filter((review) => matchesEmotionFilter(viewOf(review), emotion)) : found),
    [found, emotion, viewOf],
  );
  const emotionOptions = emotionFilterKeys(catalog).filter((key) => key !== FOLLOW_UP)
    .map((key) => ({ value: key, label: `${key === PENDING ? copy.pending : emotionLook(key, english).label} (${counts[key]})` }));

  const slots = {
    row: (review) => <AnalysisSignal view={viewOf(review)} english={english} />,
    details: (review) => <AnalysisDetails view={viewOf(review)} english={english} />,
  };

  return (
    <>
      <PageHead help={ready ? words.policy(rules.auto_publish_days) : undefined} />
      <PageTabs
        name="reviews"
        label={english ? 'Kind of review' : 'نوع التقييم'}
        english={english}
        active={source}
        onSelect={(key) => onChoose({ source: key })}
        tabs={REVIEW_SOURCES.map((key) => ({
          id: key, ar: analysisCopy(false).kind[key], en: analysisCopy(true).kind[key], alert: true,
          count: ready ? waiting[key] : undefined, countText: words.toDecide(waiting[key]), countLabel: countWords('reviewToDecide', waiting[key], english ? 'en' : 'ar'),
        }))}
      >
        {ready ? (
          <ReviewRulesContext.Provider value={rules}>
            <TabActions><ReviewFigures summary={reviewSummary(ofSource)} english={english} showDistribution={showDistribution} /></TabActions>
            <div className={styles.page}>
              <div className={styles.tools} role="search" aria-label={english ? 'Find reviews' : 'البحث في التقييمات'}>
                <div className={bar.search}>
                  <SearchInput lang={english ? 'en' : 'ar'} placeholder={english ? 'Search by customer, product or words…' : 'بحث بالعميل أو المنتج أو النص…'}
                    label={english ? 'Search reviews' : 'بحث في التقييمات'} value={search} onChange={(q) => onChoose({ q })} />
                </div>
                <QueueFilter value={queueFilter} onChange={(queue) => onChoose({ queue })} counts={queueCounts(shown, now)} english={english} keys={STATUS_QUEUE_FILTERS} />
                <div className={styles.end}>
                  <button type="button" className={look.chip} aria-pressed={emotion === FOLLOW_UP} title={copy.followUpHint}
                    onClick={() => onChoose({ emotion: emotion === FOLLOW_UP ? null : FOLLOW_UP })}>
                    <Flag size={14} strokeWidth={2} aria-hidden="true" className={styles.flag} />
                    {copy.followUp}
                    <span className={look.count}>{counts[FOLLOW_UP]}</span>
                  </button>
                  <div className={bar.choice} data-used={Boolean(emotion && emotion !== FOLLOW_UP) || undefined}>
                    <SelectField ariaLabel={copy.filterLabel} placeholder={copy.allEmotions} options={emotionOptions}
                      value={emotion === FOLLOW_UP ? '' : emotion} onChange={(event) => onChoose({ emotion: event.target.value || null })} />
                  </div>
                  <div className={bar.choice} data-used={Boolean(rating) || undefined}>
                    <SelectField ariaLabel={english ? 'Filter by rating' : 'تصفية حسب التقييم'} placeholder={english ? 'All stars' : 'كل النجوم'}
                      options={RATINGS.map((value) => ({ value, label: countWords('star', Number(value), english ? 'en' : 'ar') }))}
                      value={rating} onChange={(event) => onChoose({ rating: event.target.value || null })} />
                  </div>
                </div>
              </div>
              {analysis.unavailable ? <AnalysisServiceNotice english={english} /> : null}
              <ReviewModerationBoard
                key={[source, queueFilter, emotion, rating, search].join('|')}
                reviews={shown}
                all={reviews}
                filter={queueFilter}
                now={now}
                english={english}
                api={api}
                notify={notify}
                analysis={slots}
                searched={Boolean(search.trim() || rating || emotion)}
                onClear={() => onChoose({ q: null, rating: null, emotion: null })}
                onShowAll={() => onChoose({ queue: 'all' })}
                openKey={chosen.review}
                onOpen={(review) => onChoose({ review })}
                suspended={Boolean(emailTo)}
                onUpdated={onUpdated}
                onEmailReply={setEmailTo}
                onOpenConversation={onOpenConversation}
              />
            </div>
          </ReviewRulesContext.Provider>
        ) : <ListState status={status} error={loadError} english={english} onRetry={onRetry} />}
      </PageTabs>

      <ReviewEmailReplyModal
        key={emailTo ? reviewKey(emailTo) : 'none'}
        review={emailTo}
        rules={rules}
        english={english}
        subjectFor={(review) => emailSubject(review, english)}
        send={sendEmail}
        notify={notify}
        onClose={() => setEmailTo(null)}
      />
    </>
  );
}
