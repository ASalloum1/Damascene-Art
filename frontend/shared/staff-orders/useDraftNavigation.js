import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { pushRoute, replaceRoute } from '../staffRouter.mjs';

/** Whether any form on the page, or in a dialog over it, holds something typed and not saved. `part` looks in one element only. */
export function hasDraft(part = document) {
  return Boolean(part?.querySelector('[data-edited=true]'));
}

function currentUrl() {
  return window.location.pathname + window.location.search;
}

function currentIndex() {
  return window.navigation?.currentEntry?.index ?? window.history.state?.staffIndex ?? 0;
}

export default function useDraftNavigation(routeState, setLocationTick) {
  const pending = useRef(null);
  const released = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [revision, setRevision] = useState(0);

  const confirmDiscard = useCallback(() => new Promise((resolve) => {
    if (pending.current) return resolve(false);
    // History navigation can also start inside the mobile drawer or a header menu.
    document.querySelector('header dialog:modal')?.close();
    const menu = document.activeElement?.closest('[popover]');
    if (menu) document.querySelector(`[popovertarget="${menu.id}"]`)?.focus();
    // Staff confirmations use a portal below the browser's top-layer menus.
    document.querySelector('header [popover]:popover-open')?.hidePopover();
    pending.current = resolve;
    setConfirming(true);
  }), []);

  // A form that closes can change the address before React removes its `data-edited` mark. That is
  // the same decision, so it must not ask a second time.
  const release = useCallback(() => {
    released.current = true;
    setTimeout(() => { released.current = false; });
  }, []);

  const answer = useCallback((discard) => {
    if (discard) release();
    // The question goes first, so the form is back on top when it closes and can return the focus.
    flushSync(() => setConfirming(false));
    pending.current?.(discard);
    pending.current = null;
  }, [release]);

  const leave = useCallback(async (action) => {
    if (hasDraft() && !released.current) {
      if (!await confirmDiscard()) return;
      // A query change can keep the same page mounted. Drop its local edits too.
      setRevision((value) => value + 1);
    }
    return action();
  }, [confirmDiscard]);

  const navigate = useCallback((url, { replace = false } = {}) => {
    if (replace && url === currentUrl()) {
      setLocationTick((tick) => tick + 1);
      return;
    }
    return leave(() => {
      if (replace) replaceRoute(url);
      else pushRoute(url);
      setLocationTick((tick) => tick + 1);
    });
  }, [leave, setLocationTick]);

  useEffect(() => {
    const url = currentUrl();
    const index = currentIndex();
    let restored;
    let approved;

    function handlePopState() {
      const target = currentUrl();
      if (target === url) {
        const ask = restored;
        restored = null;
        ask?.();
        return;
      }
      if (target === approved || !hasDraft()) {
        setLocationTick((tick) => tick + 1);
        return;
      }

      // Back and Forward already changed the address. Restore it before asking,
      // then replay just the requested traversal if the user discards.
      const delta = index - currentIndex();
      const ask = () => leave(() => {
        approved = target;
        window.history.go(delta ? -delta : -1);
      });
      if (delta) {
        restored = ask;
        window.history.go(delta);
      } else {
        pushRoute(url);
        ask();
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [routeState, leave, setLocationTick]);

  // A reload, a closed tab or another site leaves the app: only the browser can ask there, in its own words.
  useEffect(() => {
    function warn(event) {
      if (!hasDraft()) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const draftGuard = useMemo(
    () => ({ confirming, confirmDiscard, release, answer }),
    [confirming, confirmDiscard, release, answer],
  );
  return { draftGuard, revision, navigate, leave };
}
