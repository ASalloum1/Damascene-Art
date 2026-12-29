import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { useConnected } from './useConnection';
import { EDGE_COPY } from './words';

// How Chrome, Firefox and Safari say that a file of the site did not come, and Vite about a page's styles.
const DID_NOT_COME = /dynamically imported module|importing a module script failed|unable to preload css|module script/i;
const AGAIN = 'damascene.page.again.v1', ONCE_IN = 60_000;

/** A page that was open while the shop published a new version asks for files that are gone. Loading it anew helps, once: a second failure is said. */
function mayReload(place: string) {
  try {
    const { at, when } = JSON.parse(sessionStorage.getItem(AGAIN) ?? '{}') as { at?: string; when?: number };
    if (at === place && Date.now() - (when ?? 0) < ONCE_IN) return false;
    sessionStorage.setItem(AGAIN, JSON.stringify({ at: place, when: Date.now() }));
    return true;
  } catch { return false; }
}

/**
 * For the `errorElement` of a route: a page whose files did not come, or that broke while it was drawn. `again`: it is being
 * loaded anew by itself, so there is nothing to say but that the page opens. `offline`: it opens by itself when the connection is back.
 */
export function usePageFailure() {
  const error = useRouteError(), { lang } = useLang(), words = EDGE_COPY[lang], here = useConnected(), go = useNavigate();
  const { pathname, search, key } = useLocation(), place = `${pathname}${search}`, head = useRef<HTMLHeadingElement>(null);
  const lost = DID_NOT_COME.test(error instanceof Error ? error.message : String(error));
  const [offline] = useState(() => lost && !navigator.onLine), [again] = useState(() => lost && navigator.onLine && mayReload(place));
  useEffect(() => { console.error('usePageFailure: the page could not be shown', place, error); }, [place, error]);
  useEffect(() => { if (again || (offline && here)) location.reload(); else head.current?.focus({ preventScroll: true }); }, [again, offline, here]);
  const state = again ? 'again' as const : offline ? 'offline' as const : lost ? 'unreachable' as const : 'broken' as const;
  const { title, line } = state === 'again' ? { title: words.waiting, line: '' } : words.failed[state];
  useTitle(title);
  return {
    state, title, line, words, head,
    /** Loads the page anew. */
    retry: () => location.reload(),
    /** To the page before, or undefined when the visit began here. */
    back: key === 'default' ? undefined : () => void go(-1),
  };
}
