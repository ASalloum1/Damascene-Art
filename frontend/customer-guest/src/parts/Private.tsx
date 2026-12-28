import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { rememberPlace, restorePlace } from '@shared/pagePlace.mjs';
import { Navigate, Outlet, useLocation, useNavigation } from 'react-router';
import { checkCustomerSession, customerSession, onCustomerSession } from '../lib/customer';
import { useSessionEnded } from '../edges/useSessionCheck';
import { useLang } from '../lib/lang';
import { useWayBack } from '../lib/places';
import { useSession } from '../lib/session';

/** The pages of a signed-in customer. Anybody else sees `guest` at the same address: why the page asks for signing in (parts/SignInFirst). */
export function Private({ guest }: { guest: ReactNode }) {
  const { user, status } = useSession();
  const { pathname } = useLocation();
  if (!user) return status === 'ready' ? <SignedOut>{guest}</SignedOut> : <SessionNotice />;
  return (
    <>
      <PrivatePage key={user.id} hidden={status !== 'ready'} page={pathname}><Outlet /></PrivatePage>
      {status !== 'ready' && <SessionNotice over />}
    </>
  );
}

/** When the session ended while the page was open, the page is gone and its focus with it: the reason takes the focus, so a screen reader says it. */
function SignedOut({ children }: { children: ReactNode }) {
  const ended = useSessionEnded(), said = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (document.activeElement === document.body) said.current?.focus(); }, []);
  return <>{ended && <p ref={said} className="session-over" tabIndex={-1}>{ended}</p>}{children}</>;
}

/** Sign-in and register: a customer who is already signed in goes on to where they were going. */
export function GuestOnly() {
  const { user, status } = useSession();
  const { to } = useWayBack();
  const navigation = useNavigation();
  // A session check can finish while the page chosen in the header is still loading.
  if (user && status === 'ready') return navigation.state === 'idle' ? <Navigate to={to} replace /> : null;
  return status === 'ready' ? <Outlet /> : <SessionNotice />;
}

function SessionNotice({ over = false }: { over?: boolean }) {
  const { t } = useLang();
  const { status } = useSession();
  return (
    <div className="session-notice" data-over={over || undefined}>
      {status === 'unavailable'
        ? <div role="alert"><p>{t('تعذّر التحقق من الجلسة، أعد المحاولة.', 'Could not verify your session. Try again.')}</p><button className="solid" onClick={() => void checkCustomerSession()}>{t('إعادة المحاولة', 'Try again')}</button></div>
        : <p role="status">{t('جارٍ التحقق من الجلسة…', 'Checking your session…')}</p>}
    </div>
  );
}

type Away = { dialog: HTMLDialogElement; opener: Element | null };
/**
 * An open modal dialog blocks everything outside it, "Try again" too, even while the page around it is hidden. So it
 * closes with the page, without the page hearing of it, and opens again with it.
 */
const putDialogsAway = (page: HTMLElement): Away[] => [...page.querySelectorAll<HTMLDialogElement>('dialog:modal')].map((dialog) => {
  dialog.addEventListener('close', (event) => event.stopImmediatePropagation(), { capture: true, once: true });
  dialog.close();
  return { dialog, opener: document.activeElement };
});
const bringDialogsBack = (dialogs: Away[]) => dialogs.forEach(({ dialog, opener }) => {
  // The browser gives the focus back to the control that had it when the dialog opened.
  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  dialog.showModal();
});

/**
 * While the server is asked again who is signed in, the page stays with everything typed in it, but hidden and out of
 * reach, so another customer never sees it. When the same customer is confirmed, the focus and the scrolling return to
 * where they were. It is keyed by customer, so nothing of one customer's place reaches the next.
 */
function PrivatePage({ hidden, page, children }: { hidden: boolean; page: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const place = useRef<(ReturnType<typeof rememberPlace> & { dialogs: Away[] }) | null>(null);
  // The session tells its listeners before React hides the page, while the place can still be read. A place that is not
  // restored yet stays: checks can follow each other closely.
  useEffect(() => onCustomerSession(() => {
    if (customerSession().status !== 'ready' && box.current) place.current ??= { ...rememberPlace(), dialogs: putDialogsAway(box.current) };
  }), []);
  useLayoutEffect(() => { place.current = null; }, [page]); // a place on one page means nothing on another
  useLayoutEffect(() => {
    if (hidden || !place.current) return;
    // After a return from the back-forward cache, the page shows only later in this task.
    const frame = requestAnimationFrame(() => {
      if (!place.current) return;
      const { focused, scrolled, dialogs } = place.current;
      place.current = null;
      bringDialogsBack(dialogs);
      // The header stays usable during the check, so the focus may be there by now.
      const moved = !dialogs.length && !document.activeElement?.contains(focused);
      restorePlace({ focused: moved ? null : focused, scrolled });
    });
    return () => cancelAnimationFrame(frame);
  }, [hidden]);
  return <div ref={box} className="private" inert={hidden} data-hidden={hidden || undefined}>{children}</div>;
}
