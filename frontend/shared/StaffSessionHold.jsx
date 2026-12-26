import { useEffect, useLayoutEffect, useRef } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import { staffSession } from './browserStaffSession.mjs';
import { rememberPlace, restorePlace } from './pagePlace.mjs';
import { SessionHeldContext } from './sessionHeld.js';
import './StaffSessionHold.css';

function keepKeysFromPage(event) {
  event.stopPropagation();
}

/**
 * Keeps a signed-in page mounted, with everything typed in it, but hidden and out of reach while the
 * server is asked again who is signed in, so another account never sees it. When the same person is
 * confirmed, the focus and the scrolling return to where they were.
 *
 * @param {boolean} held — hide the page and show `screen`
 * @param {React.ReactNode} screen — the checking or retry screen
 * @param {React.ReactNode} children — the page
 */
export default function StaffSessionHold({ held, screen, children }) {
  const { preferences } = useAuthPreferences();
  const cover = useRef(null);
  const place = useRef(null);

  // The session store tells its listeners before React hides the page, while the place can still be read.
  // A place not restored yet stays: checks can follow each other closely.
  useEffect(() => staffSession.subscribe(() => {
    if (staffSession.snapshot().status !== 'ready') place.current ??= rememberPlace();
  }), []);

  useLayoutEffect(() => {
    if (held) {
      // The page can hold an open modal <dialog>, which blocks everything outside it even while
      // hidden. Only a newer modal <dialog> above it keeps "Try again" usable.
      cover.current.showModal();
      cover.current.focus();
      window.addEventListener('keydown', keepKeysFromPage, true);
      return () => window.removeEventListener('keydown', keepKeysFromPage, true);
    }
    if (!place.current) return undefined;
    // After a return from the back-forward cache, #root shows only later in this task.
    const frame = requestAnimationFrame(() => {
      restorePlace(place.current);
      place.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [held]);

  return (
    <>
      <div hidden={held} inert={held} aria-hidden={held}><SessionHeldContext value={held}>{children}</SessionHeldContext></div>
      {held ? (
        <dialog
          ref={cover}
          className="staff-session-cover"
          aria-label={preferences.language === 'en' ? 'Session check' : 'التحقق من الجلسة'}
          tabIndex={-1}
          closedby="none"
          onCancel={(event) => event.preventDefault()}
        >
          {screen}
        </dialog>
      ) : null}
    </>
  );
}
