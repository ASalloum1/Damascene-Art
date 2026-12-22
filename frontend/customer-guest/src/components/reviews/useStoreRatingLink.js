import { useEffect } from 'react';
import { useApi } from '../../context/apiContext.js';
import { followEmailLink, useStoreFeedbackState } from './storeFeedbackStore.js';

/**
 * Opens the store rating window for the order an email asked about (`/orders/12?rate=store`,
 * #382), whichever order the site would ask about by itself. `order` is null until it has
 * loaded. `onClosed` runs once the customer has closed the window, to take the request out of
 * the address: a reload before that opens the window again, and nothing does after it.
 */
export function useStoreRatingLink({ asked, order, onClosed }) {
  const { session } = useApi();
  const { owner, emailLink } = useStoreFeedbackState();
  // The store starts over for each customer, so a window opened before that would be lost.
  const ready = asked && owner != null && owner === session.user?.id;
  const closed = ready && emailLink === 'closed';

  useEffect(() => {
    if (ready && !closed) followEmailLink(order);
  }, [ready, closed, order]);

  useEffect(() => {
    if (closed) onClosed();
  }, [closed, onClosed]);
}
