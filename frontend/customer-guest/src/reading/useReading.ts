import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import type { Both, Part } from './words/part';

/**
 * A page that is only read, in the customer's language. An address that ends in `#id` opens the page at that part: give the
 * element of each part `id={id}` and `tabIndex={-1}`, and the focus goes there too. `at` is the part the address names.
 */
export function useReading({ tab, title }: { tab: Both<string>; title: Both<string> }, texts: Part[]) {
  const { lang } = useLang(), { hash, key } = useLocation(), at = texts.find(({ id }) => hash === `#${id}`)?.id ?? null;
  useTitle(tab[lang]);
  // The page itself scrolls there (ScrollRestoration in parts/Frame.tsx).
  useEffect(() => { if (at) document.getElementById(at)?.focus({ preventScroll: true }); }, [at, key]);
  return { title: title[lang], at, texts: texts.map((one) => ({ id: one.id, title: one.title[lang], text: one.text[lang] })) };
}
