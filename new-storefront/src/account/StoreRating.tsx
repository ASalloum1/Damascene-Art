import { Star } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router';
import { useAssistantOpen } from '../assistant/open';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { Stars } from '../parts/Stars';
import '../styles/store-rating.css';
import { ReviewState } from './ReviewState';
import { useOrderRating, useRatingWindow, type RateableOrder } from './storeRating';
import { RATE } from './words/rate';

const RatingWindow = lazy(() => import('./RatingWindow').then((module) => ({ default: module.RatingWindow })));
// It never interrupts an order in progress, and stays off product pages, where it would cover the review form, and off
// every page with a form to fill, where it covers a third of a phone.
const AWAY = /^\/(cart|checkout|confirmation|products\/|custom-order|scene-editor|contact|addresses|login|register|check-email|activate|forgot-password|reset-password|confirm-email)/;

/** The question about the store's service after a delivery. The frame shows it once, above every page. */
export function StoreRating() {
  const { status } = useSession();
  const { pathname } = useLocation();
  const asked = useRatingWindow(), talking = useAssistantOpen();
  if (!asked || AWAY.test(pathname)) return null;
  // Behind the assistant, and while the server is asked again who is signed in, it waits out of sight with what was typed in it.
  return <Suspense fallback={null}><RatingWindow key={asked.order.id} {...asked} hidden={talking || status !== 'ready'} /></Suspense>;
}

/** Under a received order: the rating it was given, or the button that asks for one. */
export function StoreRatingRow({ order }: { order: RateableOrder }) {
  const { lang } = useLang();
  const { received, rating, ask } = useOrderRating(order), words = RATE[lang];
  if (!received) return null;
  return (
    <div className="rate-row">
      {rating ? <p><span>{words.yours}</span> <Stars value={rating.rating} /> <ReviewState status={rating.status} /></p>
        : <button type="button" className="quiet" onClick={ask}><Star aria-hidden /> {words.ask}</button>}
    </div>
  );
}
