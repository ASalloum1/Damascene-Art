import { useEffect, useLayoutEffect, useRef } from 'react';
import { rememberPlace, restorePlace } from '../../../shared/pagePlace.mjs';
import { customerSessionSnapshot, subscribeCustomerSession } from '../api/customerAuth.js';
import { CustomerPrivateVisibilityContext } from './customerPrivateVisibilityContext.js';

/**
 * An open modal <dialog> blocks everything outside it, "Try again" too, even while the page around it is
 * hidden. So it closes with the page, without the page hearing of it, and opens again with it.
 */
function putDialogsAway(page) {
  return [...page.querySelectorAll('dialog:modal')].map((dialog) => {
    dialog.addEventListener('close', (event) => event.stopImmediatePropagation(), { capture: true, once: true });
    dialog.close();
    return { dialog, opener: document.activeElement };
  });
}

function bringDialogsBack(dialogs) {
  for (const { dialog, opener } of dialogs) {
    // The browser gives the focus back to the control that had it when the dialog opened.
    opener.focus({ preventScroll: true });
    dialog.showModal();
  }
}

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
  const page = useRef(null);
  const place = useRef(null);

  // The session store tells its listeners before React hides the page, while the place can still be read.
  // A place not restored yet stays: checks can follow each other closely.
  useEffect(() => subscribeCustomerSession(() => {
    if (customerSessionSnapshot().status !== 'ready') place.current ??= { ...rememberPlace(), dialogs: putDialogsAway(page.current) };
  }), []);

  useLayoutEffect(() => { place.current = null; }, [pageKey]);

  useLayoutEffect(() => {
    if (hidden || !place.current) return undefined;
    // After a return from the back-forward cache, the page shows only later in this task.
    const frame = requestAnimationFrame(() => {
      const { focused, scrolled, dialogs } = place.current;
      place.current = null;
      bringDialogsBack(dialogs);
      // The header stays usable during the check, so the focus may be there by now.
      const moved = !dialogs.length && !document.activeElement?.contains(focused);
      restorePlace({ focused: moved ? null : focused, scrolled });
    });
    return () => cancelAnimationFrame(frame);
  }, [hidden]);

  return (
    <CustomerPrivateVisibilityContext.Provider value={hidden}>
      <div ref={page} data-customer-private-content hidden={hidden} inert={hidden} aria-hidden={hidden ? 'true' : undefined}>
        {children}
      </div>
    </CustomerPrivateVisibilityContext.Provider>
  );
}
