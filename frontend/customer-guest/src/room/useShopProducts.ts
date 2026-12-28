import { useDeferredValue, useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { catalogue } from './scenes';

/** Without the small signs over and under Arabic letters, which nobody types in a search. */
const plain = (text: string | null) => (text ?? '').toLocaleLowerCase().replace(/[\u064b-\u0652]/g, '').trim();

export type ShopProducts = {
  state: 'loading' | 'failed' | 'ready'; retry: () => void;
  /** For a search <input>. It looks at the names in both languages. */
  search: { value: string; onChange: (event: ChangeEvent<HTMLInputElement>) => void };
  /** What the search leaves; all of the shop's products without one, sold-out ones too: a scene can still be made of them. */
  options: { product: Piece; name: string; picture: string | null; soldOut: boolean; chosen: boolean }[];
  /** Where the keyboard starts: the product's id. A search field with the focus would raise a phone's keyboard over the products. */
  startsAt: number | null; start: RefObject<HTMLButtonElement | null>;
};

/** The products of the shop, to take one's photo for a scene. Call it in what is mounted only while the customer chooses. */
export function useShopProducts(chosen: number | null): ShopProducts {
  const { lang } = useLang();
  const { data, failed, retry } = useLoad('scene-products', catalogue);
  const [query, setQuery] = useState('');
  const wanted = plain(useDeferredValue(query)), start = useRef<HTMLButtonElement>(null);
  const here = data !== undefined;
  // A frame later: a <dialog> that opens around it takes the focus first. Not away from the search, if the products come after it was begun.
  useEffect(() => {
    if (!here) return;
    const frame = requestAnimationFrame(() => { if (!(document.activeElement instanceof HTMLInputElement)) start.current?.focus(); });
    return () => cancelAnimationFrame(frame);
  }, [here]);
  const found = (data ?? []).filter((one) => !wanted || plain(one.name).includes(wanted) || plain(one.english_name).includes(wanted));
  return {
    state: data ? 'ready' : failed ? 'failed' : 'loading', retry, search: { value: query, onChange: (event) => setQuery(event.target.value) },
    options: found.map((product) => ({ product, name: nameOf(product, lang), picture: product.images[0] ?? null, soldOut: !product.in_stock, chosen: product.id === chosen })),
    startsAt: (data?.find(({ id }) => id === chosen) ?? data?.[0])?.id ?? null, start,
  };
}
