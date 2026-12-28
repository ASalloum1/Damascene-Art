import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { EDGE_COPY } from './words';

/** An address that leads nowhere, and a product or a category that is not there (any more). An order says it itself. */
export function useMissing(what: 'page' | 'product' | 'category' = 'page') {
  const { lang } = useLang(), words = EDGE_COPY[lang], { tab, title, line } = words.missing[what];
  useTitle(tab);
  return { words, title, line };
}
