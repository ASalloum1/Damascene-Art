// Each review's analysis view, computed once per list (#238).

import { useCallback, useMemo } from 'react';
import { reviewKey } from '../reviewModeration/reviewModerationModel.js';
import { analysisView, followUpKeys } from './reviewAnalysisModel.js';

export function useReviewAnalysis(reviews, catalog) {
  const followUp = useMemo(() => followUpKeys(catalog), [catalog]);
  const views = useMemo(
    () => new Map(reviews.map((review) => [reviewKey(review), analysisView(review, catalog, followUp)])),
    [reviews, catalog, followUp],
  );
  const viewOf = useCallback(
    (review) => views.get(reviewKey(review)) ?? analysisView(review, catalog, followUp),
    [views, catalog, followUp],
  );
  return { followUp, viewOf, unavailable: catalog?.service === 'unavailable' };
}
