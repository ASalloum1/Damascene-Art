import { lazy, Suspense } from 'react';
import { useStoreQuestion } from '../account/useStoreQuestion';

const StoreQuestion = lazy(() => import('./StoreQuestion').then((module) => ({ default: module.StoreQuestion })));

/**
 * The question about the store's service after a delivery. The site asks it by itself at the end of the page, above the footer, where it
 * covers nothing. Whoever pressed a button for it, or the link of an email, gets it at once as a window.
 */
export function StoreAsks() {
  const question = useStoreQuestion();
  return question && <Suspense fallback={null}><StoreQuestion key={question.order.id} question={question} /></Suspense>;
}
