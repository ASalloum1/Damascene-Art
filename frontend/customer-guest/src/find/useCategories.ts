import { countWords } from '@shared/countWords.mjs';
import { useMemo } from 'react';
import { errorText } from '../lib/answer';
import { api, ApiError, shop, toPiece, type Category, type Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { CATEGORY } from './words/category';

/** A kind of products. `pictures` are of its products in stock, the shop's newest first; none before they have loaded. `count`: «8 منتجات», also what is sold out. */
export type KindOfProducts = { id: number; name: string; to: string; pictures: string[]; count: string };

/** The categories that have products, in the order the store gave them. Sets the browser's title. */
export function useCategories() {
  const { lang } = useLang();
  useTitle(CATEGORY[lang].categories);
  const { data, failed, error, retry } = useLoad('categories', shop.categories);
  const { data: pieces } = useLoad('pieces', shop.all);
  const pictures = useMemo(() => {
    const of = new Map<number, string[]>();
    for (const { category, images } of pieces ?? []) if (category && images[0]) of.set(category.id, [...(of.get(category.id) ?? []), images[0]]);
    return of;
  }, [pieces]);
  return {
    state: data ? (data.length ? 'some' as const : 'none' as const) : failed ? 'failed' as const : 'loading' as const, problem: !data && failed ? errorText(error, lang) : null, retry,
    kinds: (data ?? []).map((one): KindOfProducts => ({ id: one.id, name: nameOf(one, lang), to: `/categories/${one.id}`, pictures: pictures.get(one.id) ?? [], count: one.products_count ? countWords('product', one.products_count, lang) : '' })),
  };
}

type Answer = { category: Category; products: Piece[] };
const load = (id: string): Promise<Answer> => api<{ data: { category: Category; products: Parameters<typeof toPiece>[0][] } }>(`/customers/categories/${id}/products`)
  .then(({ data }) => ({ category: data.category, products: data.products.map(toPiece) }));

/** The products of one category. `id` is what stands in the address. Sets the browser's title. */
export function useCategory(id: string) {
  const { lang } = useLang();
  const words = CATEGORY[lang], whole = /^[1-9]\d*$/.test(id);
  const { data, failed, error, retry } = useLoad(whole ? `category:${id}` : null, () => load(id));
  // The name is often here before the products.
  const { data: kinds } = useLoad('categories', shop.categories);
  const category = data?.category ?? kinds?.find((one) => String(one.id) === id), name = category ? nameOf(category, lang) : null;
  const missing = !whole || (error instanceof ApiError && error.status === 404);
  useTitle(missing ? null : name ?? words.categories); // «not found» names itself
  return {
    /** `missing`: deleted, hidden by the store, or never there: show `pages/NotFound`. */
    state: missing ? 'missing' as const : data ? (data.products.length ? 'some' as const : 'none' as const) : failed ? 'failed' as const : 'loading' as const,
    problem: !data && failed && !missing ? errorText(error, lang) : null, retry,
    /** Null until it is known. */
    name, products: data?.products ?? [], count: data?.products.length ? countWords('product', data.products.length, lang) : '',
  };
}
