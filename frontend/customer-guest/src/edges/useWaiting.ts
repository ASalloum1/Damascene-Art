import { useEffect, useState } from 'react';
import { useNavigation } from 'react-router';
import { useLang } from '../lib/lang';
import { EDGE_COPY } from './words';

/** What comes at once needs no word: it would only flicker. */
const SOON = 400;
const LONG = 8000;

/** A wait that is worth saying: `waiting` after a moment, `long` once it takes unusually long. `line` is the sentence, or null. */
export function useWaiting(on: boolean) {
  const { lang } = useLang(), words = EDGE_COPY[lang], [past, setPast] = useState<0 | 1 | 2>(0);
  useEffect(() => {
    if (!on) return;
    const soon = setTimeout(() => setPast(1), SOON), long = setTimeout(() => setPast(2), LONG);
    return () => { clearTimeout(soon); clearTimeout(long); setPast(0); };
  }, [on]);
  const waiting = on && past > 0, long = on && past === 2;
  return { waiting, long, line: long ? words.waitingLong : waiting ? words.waiting : null };
}

/** The next page is on its way. The page before stays until it is here. */
export const usePageWait = () => useWaiting(useNavigation().state === 'loading');
