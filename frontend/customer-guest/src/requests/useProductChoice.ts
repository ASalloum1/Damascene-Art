import { useDeferredValue, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { enterStays, requestProducts, type RequestLine } from './lines';

const OTHER = 'أخرى';
const plain = (text: string) => text.toLocaleLowerCase().trim();

export type ProductOption = {
  product: Piece; name: string;
  /** Its category; null when that is «أخرى». */
  category: string | null; picture: string | null;
  /** Null when it is sold out: it can still be made. */
  price: number | null;
  chosen: boolean;
  /** The number of the product of this request that already is this one: it cannot be chosen twice. */
  takenBy: number | null;
};
export type ProductChoice = {
  state: 'loading' | 'failed' | 'ready'; retry: () => void;
  /** For a search <input>. It looks at the names of products and categories in both languages. */
  search: { value: string; onChange: (event: ChangeEvent<HTMLInputElement>) => void; onKeyDown: (event: KeyboardEvent) => void };
  /** What the search leaves; all of the shop's products without one. For a name, those of painted tile are left out. */
  options: ProductOption[];
  /** The search found some of those. */
  noWords: boolean;
  /** The customer describes the product instead. */
  otherChosen: boolean;
  /**
   * Where the keyboard starts: the product's id, or 'other'. Put `start` on that control: a search field with the focus
   * would raise a phone's keyboard over the products.
   */
  startsAt: number | 'other' | null; start: RefObject<HTMLButtonElement | null>;
};

/** Choosing a product for one line of a request, or with `named` one to put a name on. Call it in what is mounted only while the customer chooses. */
export function useProductChoice(current: RequestLine, named: boolean, taken: Map<number, number>): ProductChoice {
  const { lang } = useLang();
  const { data, failed, retry } = useLoad('request-products', requestProducts);
  const [query, setQuery] = useState('');
  const wanted = plain(useDeferredValue(query));
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => { start.current?.focus(); }, []);

  const takesIt = (one: Piece) => !named || one.lettering !== 'none';
  const matching = (data ?? []).filter((one) => !wanted || [one.name, one.english_name, one.category?.name, one.category?.english_name].some((text) => plain(text ?? '').includes(wanted))), found = matching.filter(takesIt);
  const free = data?.find((one) => one.id === current.product?.id) ?? data?.find((one) => !taken.has(one.id) && takesIt(one));
  return {
    state: data ? 'ready' : failed ? 'failed' : 'loading', retry,
    search: { value: query, onChange: (event) => setQuery(event.target.value), onKeyDown: enterStays },
    options: found.map((product) => ({
      product, name: nameOf(product, lang), category: product.category && product.category.name !== OTHER ? nameOf(product.category, lang) : null,
      picture: product.images[0] ?? null, price: product.in_stock ? product.price : null, chosen: current.product?.id === product.id, takenBy: taken.get(product.id) ?? null,
    })),
    noWords: Boolean(wanted) && found.length < matching.length,
    otherChosen: current.choice === 'other', startsAt: current.choice === 'other' ? 'other' : free?.id ?? null, start,
  };
}
