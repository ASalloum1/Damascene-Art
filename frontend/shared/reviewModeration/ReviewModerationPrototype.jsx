// PROTOTYPE ONLY (#96 review moderation). Mounted by the two review pages in place
// of their list when `?variant=` is set. Picks the variant, wires the stand-in API,
// marks the data as prototype-only, and shows the switcher bar.

import { lazy, Suspense, useCallback, useMemo } from 'react';
import { FlaskConical } from 'lucide-react';
import { createPrototypeApi } from './reviewModerationPrototypeData.js';
import { reviewSummary } from './reviewModerationModel.js';
import { ListState, ReviewSummaryStrip } from './ReviewModerationParts.jsx';
import PrototypeVariantBar from './PrototypeVariantBar.jsx';
import { setPrototypeParam } from './useReviewModerationPrototype.js';
import styles from './ReviewModeration.module.css';

const VARIANTS = {
  A: lazy(() => import('./ReviewModerationVariantA.jsx')),
  B: lazy(() => import('./ReviewModerationVariantB.jsx')),
  C: lazy(() => import('./ReviewModerationVariantC.jsx')),
};

export default function ReviewModerationPrototype({ prototype, reviews, ui, english, notify, onEmailReply, actor, filters, summaryDistribution = false }) {
  const { variant, state, store, showSlots } = prototype;

  const api = useMemo(
    () => createPrototypeApi({ getReviews: store.get, setReviews: store.set, state, actor }),
    [store, state, actor],
  );
  const onUpdated = useCallback(
    (updated) => store.set((list) => list.map((r) => (r.source === updated.source && r.id === updated.id ? updated : r))),
    [store],
  );

  // The real page opens Messages on the support tab: onNavigate('messages', { tab: 'support', conversationId }).
  const onOpenConversation = useCallback(
    (review) => notify?.({
      type: 'info',
      message: english
        ? `Prototype: Messages would open on conversation #${review.support_conversation.id}.`
        : `نموذج أولي: هنا تُفتح صفحة الرسائل على المحادثة رقم ${review.support_conversation.id}.`,
    }),
    [notify, english],
  );

  // Variant B replaces the page's stat cards (and the admin distribution card) with one strip.
  const summary = useMemo(() => (variant === 'B' ? reviewSummary(prototype.reviews) : null), [variant, prototype.reviews]);

  const Variant = VARIANTS[variant];
  // B keeps its toolbar when a search or filter matches nothing; only an empty source list is "no reviews".
  const sourceEmpty = (variant === 'B' ? prototype.reviews.length : reviews.length) === 0;
  const listStatus = !prototype.ready || state === 'list-loading'
    ? 'loading'
    : state === 'list-error' ? 'error' : state === 'list-empty' || sourceEmpty ? 'empty' : 'ready';

  return (
    <div className={styles.board} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <p className={styles.prototypeNote}>
        <FlaskConical size={14} aria-hidden="true" />
        {english
          ? 'Prototype: stand-in reviews. Nothing is saved, and the email reply is not sent.'
          : 'نموذج أولي: تقييمات تجريبية. لا يُحفظ أي تغيير ولا يُرسل الرد بالبريد.'}
      </p>
      {listStatus === 'ready' ? (
        <Suspense fallback={<ListState status="loading" english={english} ui={ui} />}>
          <Variant
            reviews={reviews}
            api={api}
            ui={ui}
            english={english}
            notify={notify}
            onUpdated={onUpdated}
            onEmailReply={onEmailReply}
            onOpenConversation={onOpenConversation}
            filters={filters}
            summary={summary ? <ReviewSummaryStrip summary={summary} english={english} showDistribution={summaryDistribution} /> : null}
            showSlots={showSlots}
          />
        </Suspense>
      ) : (
        <ListState status={listStatus} english={english} ui={ui} onRetry={() => setPrototypeParam('moderation-state', '')} />
      )}
      <PrototypeVariantBar variant={variant} state={state} showSlots={showSlots} english={english} />
    </div>
  );
}
