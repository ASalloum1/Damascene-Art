import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { pushRoute, replaceRoute, samePageUnder } from '../staffRouter.mjs';

/** Whether any form on the page, or in a dialog over it, holds something typed and not saved. `part` looks in one element only. */
export function hasDraft(part = document) {
  return Boolean(part?.querySelector('[data-edited=true]'));
}

// Opening or closing a record leaves the page under it as it is: only what was typed in a window is lost, or in the
// part of the page that shows one record at a time.
function losesDraft(target) {
  return samePageUnder(currentUrl(), target)
    ? Boolean(document.querySelector(':is(dialog[open], [role="dialog"], [data-record-pane]) [data-edited=true]'))
    : hasDraft();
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
  // The address that Back was approved for, so its popstate, which comes later, does not ask again.
  const approved = useRef(null);
  const [confirming, setConfirming] = useState(false);
  // `data-edited-kind`: what would be lost, where it is not typed text.
  const [kind, setKind] = useState(null);
  const [revision, setRevision] = useState(0);

  /** `lost` names what the question speaks of, where only a part of what is not saved would go. */
  const confirmDiscard = useCallback((lost) => new Promise((resolve) => {
    if (pending.current) return resolve(false);
    // History navigation can also start inside the mobile drawer or a header menu.
    document.querySelector('header dialog:modal')?.close();
    const menu = document.activeElement?.closest('[popover]');
    if (menu) document.querySelector(`[popovertarget="${menu.id}"]`)?.focus();
    // Staff confirmations use a portal below the browser's top-layer menus.
    document.querySelector('header [popover]:popover-open')?.hidePopover();
    pending.current = resolve;
    const kinds = [...document.querySelectorAll('[data-edited=true]')].map((part) => part.dataset.editedKind);
    setKind(lost ?? (kinds.includes(undefined) ? null : kinds[0]) ?? null);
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

  const leave = useCallback(async (action, loses = hasDraft()) => {
    if (loses && !released.current) {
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
    }, losesDraft(url));
  }, [leave, setLocationTick]);

  /** One step back in the history, to `target`, which the caller knows is there. */
  const back = useCallback((target, onLeave) => leave(() => {
    onLeave?.();
    approved.current = target;
    window.history.back();
  }, losesDraft(target)), [leave]);

  useEffect(() => {
    const url = currentUrl();
    const index = currentIndex();
    let restored;

    function handlePopState() {
      const target = currentUrl();
      if (target === url) {
        const ask = restored;
        restored = null;
        ask?.();
        return;
      }
      const agreed = approved.current === target;
      approved.current = null;
      if (agreed || !(samePageUnder(url, target) ? losesDraft(url) : hasDraft())) {
        setLocationTick((tick) => tick + 1);
        return;
      }

      // Back and Forward already changed the address. Restore it before asking,
      // then replay just the requested traversal if the user discards.
      const delta = index - currentIndex();
      const ask = () => leave(() => {
        approved.current = target;
        window.history.go(delta ? -delta : -1);
      }, true);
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
    () => ({ confirming, kind, confirmDiscard, release, answer }),
    [confirming, kind, confirmDiscard, release, answer],
  );
  return { draftGuard, revision, navigate, leave, back };
}
