// PROTOTYPE ONLY (#238): shows the review analysis layouts on a review screen, on the
// page's real reviews plus labelled sample reviews, all with stand-in analysis. The page
// mounts it only for `?variant=` on the dev server; #122 keeps the chosen layout's
// component and deletes this folder.

import { useCallback, useMemo, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { reviewKey, reviewSummary } from '../../reviewModeration/reviewModerationModel.js';
import { ReviewSummaryStrip } from '../../reviewModeration/ReviewModerationParts.jsx';
import AnalysisTab from '../variants/AnalysisTab.jsx';
import InlineAnalysis from '../variants/InlineAnalysis.jsx';
import OverviewAnalysis from '../variants/OverviewAnalysis.jsx';
import PrototypeBar from './PrototypeBar.jsx';
import {
  PROTOTYPE_STATES, PROTOTYPE_VARIANTS, applyStandIn, isSample, sampleEdit, withSampleApi,
} from './standIn.js';
import styles from './ReviewAnalysisPrototype.module.css';

const LAYOUTS = { a: InlineAnalysis, b: OverviewAnalysis, c: AnalysisTab };

export default function ReviewAnalysisPrototype({
  query, onQueryChange, standIn, status, reviews, hostFilter, showDistribution, api, onUpdated, english, ui, ...board
}) {
  const requested = String(query.variant ?? '').toLowerCase();
  const variant = LAYOUTS[requested] ? requested : PROTOTYPE_VARIANTS[0].key;
  const state = PROTOTYPE_STATES.some((s) => s.key === query.state) ? query.state : 'ready';
  const extended = query.emotions === '17';
  const [edits, setEdits] = useState({});
  const [now] = useState(() => Date.now());

  const data = useMemo(
    () => applyStandIn({ status, reviews, state, extended, english, data: standIn, edits, now }),
    [status, reviews, state, extended, english, standIn, edits, now],
  );
  const visible = useMemo(() => (hostFilter ? data.reviews.filter(hostFilter) : data.reviews), [data.reviews, hostFilter]);
  const byKey = useMemo(() => new Map(data.reviews.map((review) => [reviewKey(review), review])), [data.reviews]);
  const prototypeApi = useMemo(() => withSampleApi(api, byKey, english), [api, byKey, english]);
  const handleUpdated = useCallback((updated) => {
    if (isSample(updated)) setEdits((prev) => ({ ...prev, [reviewKey(updated)]: sampleEdit(updated) }));
    else onUpdated(updated);
  }, [onUpdated]);
  // Each layout scopes the page figures to the kind of review it shows.
  const renderSummary = useCallback(
    (list) => <ReviewSummaryStrip summary={reviewSummary(list)} english={english} showDistribution={showDistribution} />,
    [english, showDistribution],
  );

  const Layout = LAYOUTS[variant];

  return (
    <div className={styles.host}>
      <p className={styles.note}>
        <FlaskConical size={15} aria-hidden="true" />
        {english
          ? 'Prototype for #238: every analysis result here is stand-in data, and reviews marked (sample) are not real.'
          : 'نموذج أولي لـ #238: كل نتائج التحليل هنا بيانات بديلة، والتقييمات المعلَّمة (مثال) ليست حقيقية.'}
      </p>
      <Layout
        key={variant}
        status={data.status}
        reviews={visible}
        catalog={data.catalog}
        english={english}
        ui={ui}
        board={{
          ...board,
          api: prototypeApi,
          onUpdated: handleUpdated,
          renderSummary,
        }}
      />
      <PrototypeBar variant={variant} state={state} extended={extended} english={english} onChange={onQueryChange} />
    </div>
  );
}
