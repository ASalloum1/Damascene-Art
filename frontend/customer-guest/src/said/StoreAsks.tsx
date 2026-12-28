import { lazy, Suspense } from 'react';
import { useStoreQuestion } from '../account/useStoreQuestion';

const StoreQuestion = lazy(() => import('./StoreQuestion').then((module) => ({ default: module.StoreQuestion })));

/**
 * The question about the store's service after a delivery. The site asks it by itself with a small paper tag at the bottom right of the
 * window. Whoever pressed a button for it, or the link of an email, gets it as a window.
 */
export function StoreAsks() {
  const question = useStoreQuestion();
  return question && <Suspense fallback={null}><StoreQuestion key={question.order.id} question={question} /></Suspense>;
}
