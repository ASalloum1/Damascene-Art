import { useEffect, useLayoutEffect, useRef } from 'react';
import { rememberPlace, restorePlace } from '../../../shared/pagePlace.mjs';
import { customerSessionSnapshot, subscribeCustomerSession } from '../api/customerAuth.js';
import { CustomerPrivateVisibilityContext } from './customerPrivateVisibilityContext.js';

/**
 * A signed-in customer's page. While the server is asked again who is signed in, the page stays mounted
 * with everything typed in it, but hidden and out of reach, so another customer never sees it. When the
 * same customer is confirmed, the focus and the scrolling return to where they were. The caller keys it
 * by customer, so nothing of one customer's place reaches the next.
 *
 * @param {boolean} hidden
 * @param {string} pageKey — the page and record shown: a place on one page means nothing on another
 */
export function CustomerPrivatePage({ hidden, pageKey, children }) {
  const place = useRef(null);

  // The session store tells its listeners before React hides the page, while the place can still be read.
  // A place not restored yet stays: checks can follow each other closely.
  useEffect(() => subscribeCustomerSession(() => {
    if (customerSessionSnapshot().status !== 'ready') place.current ??= rememberPlace();
  }), []);

  useLayoutEffect(() => { place.current = null; }, [pageKey]);

  useLayoutEffect(() => {
    if (hidden || !place.current) return undefined;
    // After a return from the back-forward cache, the page shows only later in this task.
    const frame = requestAnimationFrame(() => {
      const { focused, scrolled } = place.current;
      place.current = null;
      // The header stays usable during the check, so the focus may be there by now.
      const moved = !document.activeElement?.contains(focused);
      restorePlace({ focused: moved ? null : focused, scrolled });
    });
    return () => cancelAnimationFrame(frame);
  }, [hidden]);

  return (
    <CustomerPrivateVisibilityContext.Provider value={hidden}>
      <div data-customer-private-content hidden={hidden} inert={hidden} aria-hidden={hidden ? 'true' : undefined}>
        {children}
      </div>
    </CustomerPrivateVisibilityContext.Provider>
  );
}
