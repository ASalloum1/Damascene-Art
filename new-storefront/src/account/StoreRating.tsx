import { Star } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useLang } from '../lib/lang';
import { Stars } from '../parts/Stars';
import '../styles/store-rating.css';
import { ReviewState } from './ReviewState';
import { reviewStatus } from './reviewFacts';
import { useOrderRating, type RateableOrder } from './storeRating';
import { useStoreQuestion } from './useStoreQuestion';
import { RATE } from './words/rate';

const RatingWindow = lazy(() => import('./RatingWindow').then((module) => ({ default: module.RatingWindow })));

/** The question about the store's service after a delivery. The frame shows it once, above every page. */
export function StoreRating() {
  const question = useStoreQuestion();
  return question && <Suspense fallback={null}><RatingWindow key={question.order.id} question={question} /></Suspense>;
}

/** Under a received order: the rating it was given, or the button that asks for one. */
export function StoreRatingRow({ order }: { order: RateableOrder }) {
  const { lang } = useLang();
  const { received, rating, ask } = useOrderRating(order), words = RATE[lang];
  if (!received) return null;
  return (
    <div className="rate-row">
      {rating ? <p><span>{words.yours}</span> <Stars value={rating.rating} /> <ReviewState {...reviewStatus(rating.status, lang)} /></p>
        : <button type="button" className="quiet" onClick={ask}><Star aria-hidden /> {words.ask}</button>}
    </div>
  );
}
