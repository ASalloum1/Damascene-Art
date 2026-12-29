import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { errorText } from '../lib/answer';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { fits } from './matching';
import { SEARCH } from './words/search';

/** What the shop has for these words, undefined until it is known. The server's own answer comes first, and what its comparison misses (matching.ts) after it. */
export function useMatches(asked: string) {
  const { data: answer, failed, error, retry } = useLoad(asked ? `search:${asked}` : null, () => shop.find(asked), 0);
  const { data: pieces, failed: noPieces } = useLoad(asked ? 'pieces' : null, shop.all);
  const found = useMemo(() => (answer && (answer.length || pieces || noPieces) ? [...answer, ...(pieces ?? []).filter((piece) => fits(piece, asked) && !answer.some(({ id }) => id === piece.id))] : undefined), [answer, pieces, noPieces, asked]);
  return { found, failed, error, retry };
}

/** Searching the shop by words. It searches when the customer sends them. The address keeps them (`?q=`), without an entry in the history for each search. Sets the browser's title. */
export function useSearch() {
  const { lang } = useLang();
  const words = SEARCH[lang];
  const [query, setQuery] = useSearchParams();
  const asked = (query.get('q') ?? '').trim();
  // The address arrives a while after it is sent, on a slow phone after the next one is sent. A search of this page carries its time,
  // so its late address leaves the words typed since. An address from elsewhere (Back, a link) reaches the field.
  const { key, state } = useLocation() as { key: string; state: { sent?: number } | null };
  const sent = state?.sent ?? 0;
  // Two states: a key pressed while a new address is being drawn must not build on what that drawing had set.
  const [typed, setTyped] = useState(asked);
  const [seen, setSeen] = useState({ asked, sent });
  if (seen.asked !== asked) {
    setSeen({ asked, sent: Math.max(sent, seen.sent) });
    if (sent <= seen.sent) setTyped(asked);
  }
  const input = useRef<HTMLInputElement>(null);
  // The page opened empty is ready to type in, also when a link of the site empties it.
  useEffect(() => { if (!asked) input.current?.focus({ preventScroll: true }); }, [asked, key]);
  const { found, failed, error, retry } = useMatches(asked);
  useTitle(words.title);

  const send = (next: string) => {
    setTyped(next);
    setQuery(next ? { q: next } : {}, { replace: true, preventScrollReset: true, state: { sent: Date.now() } });
    if (next && next === asked) retry(); // the same words again
  };
  return {
    /** The words of the search that is shown, '' before the first one. */
    asked, state: !asked ? 'idle' as const : found ? (found.length ? 'some' as const : 'none' as const) : failed ? 'failed' as const : 'loading' as const,
    found: found ?? [], problem: !found && failed ? errorText(error, lang) : null, retry,
    /** «3 نتائج للبحث عن «صندوق»», or that there is none, or that it searches: for a polite status that is always on the page. '' otherwise. */
    said: !asked ? '' : found ? (found.length ? words.results(found.length, asked) : `${words.emptyTitle}. ${words.emptyText(asked)}`) : failed ? '' : words.searching,
    /** For the <form>, with `role="search"`. */
    send: (event: SyntheticEvent) => { event.preventDefault(); send(typed.trim()); },
    /** Searches for these words at once: for a suggestion that is pressed. */
    searchFor: (text: string) => send(text.trim()),
    /** The ref of the field, and what to spread on it. It has the focus while nothing was searched. */
    input, field: { type: 'search' as const, value: typed, onChange: (event: { target: { value: string } }) => setTyped(event.target.value), 'aria-label': words.label, placeholder: words.placeholder, enterKeyHint: 'search' as const, autoComplete: 'off', dir: typed ? 'auto' as const : undefined },
    /** Empties the field, not the search. Offer it while `canClear`. */
    canClear: typed !== '', clear: () => { setTyped(''); input.current?.focus(); },
  };
}
